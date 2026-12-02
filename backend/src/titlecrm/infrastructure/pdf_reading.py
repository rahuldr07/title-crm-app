import asyncio
import ctypes
import io
import json
import os
import resource
import shutil
import signal
import subprocess
import sys
import tempfile
import warnings
from contextlib import suppress
from dataclasses import dataclass
from enum import StrEnum
from functools import partial
from pathlib import Path

import pypdfium2
import pypdfium2.raw
from PIL import Image, ImageOps, ImageSequence

from titlecrm.core.config import settings
from titlecrm.core.database import outside_transaction

type Box = tuple[float, float, float, float]

IMAGES = (b"\x89PNG", b"\xff\xd8\xff", b"II*\x00", b"MM\x00*")
OFFICE = (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", b"PK\x03\x04", b"{\\rtf")
OFFICE_ENDINGS = (".doc", ".docx", ".rtf", ".odt")
OFFICE_TYPES = (
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/rtf",
    "text/rtf",
    "application/vnd.oasis.opendocument.text",
)
WIDTH = 1600
THUMB = 160
SCANNED_BELOW = 20
MAX_FILE_BYTES = 256 << 20
SCRIPTING = "/org.openoffice.Office.Common/Security/Scripting"
SETTINGS = (
    (SCRIPTING, "MacroSecurityLevel", "3"),
    (SCRIPTING, "DisableMacrosExecution", "true"),
    (SCRIPTING, "DisableActiveContent", "true"),
    (SCRIPTING, "BlockUntrustedRefererLinks", "true"),
    ("/org.openoffice.Office.Writer/Content/Update", "Link", "2"),
    ("/org.openoffice.Office.Writer/Content/Update", "Field", "false"),
    ("/org.openoffice.Office.Writer/Content/Update", "Chart", "false"),
    ("/org.openoffice.Office.Calc/Content/Update", "Link", "1"),
)


@dataclass(frozen=True, slots=True)
class Line:
    text: str
    box: Box


@dataclass(frozen=True, slots=True)
class Page:
    number: int
    width: float
    height: float
    image: bytes
    thumb: bytes
    lines: tuple[Line, ...]
    scanned: bool


class ReadState(StrEnum):
    READ = "read"
    SCANNED = "scanned"
    PARTLY_SCANNED = "partly_scanned"
    UNREADABLE = "unreadable"
    LOCKED = "locked"
    NOT_A_DOCUMENT = "not_a_document"


@dataclass(frozen=True, slots=True)
class FileReading:
    state: ReadState
    page_count: int
    pages: tuple[Page, ...]


UNREADABLE = FileReading(ReadState.UNREADABLE, 0, ())


def kind_of(data: bytes, content_type: str, filename: str) -> str | None:
    if content_type == "application/pdf" or filename.lower().endswith(".pdf"):
        return "pdf" if b"%PDF-" in data[:1024] else None
    name = filename.lower()
    if (content_type in OFFICE_TYPES or name.endswith(OFFICE_ENDINGS)) and data.startswith(OFFICE):
        ending = name.rpartition(".")[2]
        if "." + ending in OFFICE_ENDINGS:
            return ending
        return (
            "doc" if data.startswith(OFFICE[0]) else "rtf" if data.startswith(OFFICE[2]) else "docx"
        )
    return "image" if data.startswith(IMAGES) else None


def child_env(folder: Path) -> dict[str, str]:
    return {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "LANG": "C.UTF-8",
        "HOME": str(folder),
    }


def write_profile(profile: Path) -> None:
    items = "".join(
        f'<item oor:path="{path}"><prop oor:name="{name}" oor:op="fuse">'
        f"<value>{value}</value></prop></item>"
        for path, name, value in SETTINGS
    )
    user = profile / "user"
    user.mkdir(parents=True, exist_ok=True)
    (user / "registrymodifications.xcu").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<oor:items xmlns:oor="http://openoffice.org/2001/registry" '
        f'xmlns:xs="http://www.w3.org/2001/XMLSchema">{items}</oor:items>'
    )


async def read_file(data: bytes, content_type: str, filename: str) -> FileReading:
    outside_transaction("pdf")
    kind = kind_of(data, content_type, filename)
    if kind is None:
        return FileReading(ReadState.NOT_A_DOCUMENT, 0, ())
    found = settings()
    with tempfile.TemporaryDirectory() as tmp:
        child = await asyncio.create_subprocess_exec(
            sys.executable,
            "-I",
            "-m",
            "titlecrm.infrastructure.pdf_reading",
            kind,
            tmp,
            str(found.pdf_max_pages),
            str(found.pdf_read_memory_mb),
            str(found.pdf_read_seconds),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
            start_new_session=True,
            env=child_env(Path(tmp)),
        )
        try:
            out, _ = await asyncio.wait_for(child.communicate(data), found.pdf_read_seconds)
        except TimeoutError:
            return UNREADABLE
        finally:
            with suppress(ProcessLookupError):
                os.killpg(child.pid, signal.SIGKILL)
            await child.wait()
        if child.returncode != 0:
            return UNREADABLE
        if out.strip() == b"locked":
            return FileReading(ReadState.LOCKED, 0, ())
        try:
            return collected(Path(tmp))
        except OSError, ValueError, KeyError, TypeError:
            return UNREADABLE


def collected(folder: Path) -> FileReading:
    found = json.loads((folder / "pages.json").read_text())
    pages = tuple(
        Page(
            number=int(page["number"]),
            width=float(page["width"]),
            height=float(page["height"]),
            image=(folder / f"{page['number']}.png").read_bytes(),
            thumb=(folder / f"{page['number']}-thumb.png").read_bytes(),
            lines=tuple(
                Line(str(text), (float(a), float(b), float(c), float(d)))
                for text, (a, b, c, d) in page["lines"]
            ),
            scanned=bool(page["scanned"]),
        )
        for page in found["pages"]
    )
    if not all(page.width > 0 and page.height > 0 for page in pages):
        raise ValueError("a page has no size")
    return FileReading(ReadState(found["state"]), int(found["page_count"]), pages)


def corner(
    page: pypdfium2.PdfPage, size: tuple[int, int], x: float, y: float
) -> tuple[float, float]:
    across, down = ctypes.c_int(), ctypes.c_int()
    pypdfium2.raw.FPDF_PageToDevice(
        page.raw, 0, 0, size[0], size[1], 0, x, y, ctypes.byref(across), ctypes.byref(down)
    )
    return across.value / size[0], down.value / size[1]


def lines_of(page: pypdfium2.PdfPage, size: tuple[int, int]) -> tuple[list[list[object]], int]:
    text = page.get_textpage()
    rects: list[tuple[float, float, float, float, str]] = []
    for index in range(text.count_rects()):
        left, bottom, right, top = text.get_rect(index)
        found = text.get_text_bounded(left, bottom, right, top).strip()
        if found:
            a, b = corner(page, size, left, bottom)
            c, d = corner(page, size, right, top)
            x0, y0, x1, y1 = min(a, c), min(b, d), max(a, c), max(b, d)
            if x1 > 0 and y1 > 0 and x0 < 1 and y0 < 1:
                rects.append((max(x0, 0), max(y0, 0), min(x1, 1), min(y1, 1), found))
    rects.sort(key=lambda rect: rect[1] + rect[3])
    groups: list[list[tuple[float, float, float, float, str]]] = []
    for rect in rects:
        last = groups[-1][-1] if groups else None
        if last and abs((last[1] + last[3]) - (rect[1] + rect[3])) / 2 <= (last[3] - last[1]) / 2:
            groups[-1].append(rect)
        else:
            groups.append([rect])
    lines: list[tuple[str, list[float]]] = []
    for group in groups:
        group.sort(key=lambda rect: rect[0])
        box = [
            min(rect[0] for rect in group),
            min(rect[1] for rect in group),
            max(rect[2] for rect in group),
            max(rect[3] for rect in group),
        ]
        lines.append((" ".join(rect[4] for rect in group), box))
    lines.sort(key=lambda line: (line[1][1], line[1][0]))
    characters = sum(not c.isspace() for rect in rects for c in rect[4])
    return [[text, box] for text, box in lines], characters


def save(image: Image.Image, folder: Path, number: int) -> None:
    image = image.convert("RGB")
    image.resize((WIDTH, max(1, round(image.height * WIDTH / image.width)))).save(
        folder / f"{number}.png"
    )
    image.resize((THUMB, max(1, round(image.height * THUMB / image.width)))).save(
        folder / f"{number}-thumb.png"
    )


def read_pdf(data: bytes, folder: Path, max_pages: int) -> tuple[int, list[dict[str, object]]]:
    try:
        document = pypdfium2.PdfDocument(data)
    except pypdfium2.PdfiumError as error:
        if error.err_code == pypdfium2.raw.FPDF_ERR_PASSWORD:
            print("locked")
            sys.exit(0)
        raise
    pages: list[dict[str, object]] = []
    for index in range(min(len(document), max_pages)):
        page = document[index]
        width, height = page.get_size()
        image = page.render(scale=WIDTH / width).to_pil()
        save(image, folder, index + 1)
        lines, characters = lines_of(page, image.size)
        pages.append(
            {
                "number": index + 1,
                "width": width,
                "height": height,
                "lines": lines,
                "scanned": characters < SCANNED_BELOW,
            }
        )
    return len(document), pages


def read_image(data: bytes, folder: Path, max_pages: int) -> tuple[int, list[dict[str, object]]]:
    warnings.simplefilter("error", Image.DecompressionBombWarning)
    with Image.open(io.BytesIO(data), formats=["PNG", "JPEG", "TIFF"]) as image:
        pages: list[dict[str, object]] = []
        for index, frame in enumerate(ImageSequence.Iterator(image)):
            if index >= max_pages:
                break
            shown = ImageOps.exif_transpose(frame)
            across, down = frame.info.get("dpi", (1, 1))
            if across != down:
                shown = shown.resize(
                    (shown.width, round(shown.height * float(across) / float(down)))
                )
            save(shown, folder, index + 1)
            pages.append(
                {
                    "number": index + 1,
                    "width": shown.width,
                    "height": shown.height,
                    "lines": [],
                    "scanned": True,
                }
            )
        return getattr(image, "n_frames", 1), pages


def read_office(
    ending: str, data: bytes, folder: Path, max_pages: int
) -> tuple[int, list[dict[str, object]]]:
    soffice = shutil.which("soffice")
    if soffice is None:
        raise FileNotFoundError("soffice")
    source = folder / f"source.{ending}"
    source.write_bytes(data)
    write_profile(folder / "profile")
    subprocess.run(
        [
            soffice,
            "--headless",
            "--norestore",
            "--nolockcheck",
            f"-env:UserInstallation={(folder / 'profile').as_uri()}",
            "--convert-to",
            "pdf",
            "--outdir",
            str(folder / "out"),
            str(source),
        ],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
        env={"HOME": str(folder), "PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"},
    )
    return read_pdf((folder / "out" / "source.pdf").read_bytes(), folder, max_pages)


def main() -> None:
    kind, tmp, max_pages, memory_mb, seconds = sys.argv[1:]
    memory = int(memory_mb) * 1024 * 1024
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_FILE_BYTES, MAX_FILE_BYTES))
    resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
    resource.setrlimit(resource.RLIMIT_CPU, (int(seconds), int(seconds)))
    folder = Path(tmp)
    reader = (
        read_pdf if kind == "pdf" else read_image if kind == "image" else partial(read_office, kind)
    )
    page_count, pages = reader(sys.stdin.buffer.read(), folder, int(max_pages))
    scanned = sum(bool(page["scanned"]) for page in pages)
    state = (
        ReadState.UNREADABLE
        if not pages
        else ReadState.SCANNED
        if scanned == len(pages)
        else ReadState.PARTLY_SCANNED
        if scanned
        else ReadState.READ
    )
    (folder / "pages.json").write_text(
        json.dumps({"state": state, "page_count": page_count, "pages": pages})
    )


if __name__ == "__main__":
    main()
