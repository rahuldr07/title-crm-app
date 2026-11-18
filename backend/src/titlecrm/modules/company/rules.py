from collections.abc import Mapping
from dataclasses import dataclass
from uuid import UUID

from titlecrm.core.refusal import Refusal, RefusalKind

STAGE_NAMES = {
    "search": "Search",
    "search_qc": "Search QC",
    "typing": "Typing",
    "typing_qc": "Typing QC",
    "rts": "RTS",
}
SCALE_SIZE = 5


@dataclass(frozen=True, slots=True)
class WorkflowDraft:
    statuses: frozenset[str]
    waits: frozenset[tuple[str, str, str]]
    access: frozenset[tuple[str, UUID, str]]
    scale: tuple[str, ...]


def check_workflow(
    draft: WorkflowDraft,
    saved: WorkflowDraft,
    stages: tuple[str, ...],
    names: Mapping[str, str],
    live: frozenset[UUID],
) -> Refusal | None:
    missing = sorted(saved.statuses - draft.statuses)
    if missing:
        name = names.get(missing[0], missing[0])
        return Refusal(
            RefusalKind.INVALID,
            "workflow.no_delete",
            f"{name} is missing; retire a status instead of removing it.",
        )
    named = draft.statuses | {status for status, _, _ in draft.waits}
    unknown = sorted(named - saved.statuses)
    if unknown:
        return Refusal(
            RefusalKind.INVALID,
            "workflow.not_waiting_status",
            f"{unknown[0]} is not a waiting status of this company.",
        )
    worked = {
        stage
        for stage, department, access in draft.access
        if access == "works" and department in live
    }
    for stage in stages:
        if stage not in worked:
            return Refusal(
                RefusalKind.INVALID,
                "workflow.stage_unworked",
                f"{STAGE_NAMES.get(stage, stage)} needs at least one department that works it.",
            )
    if len({word.strip().casefold() for word in draft.scale}) != SCALE_SIZE:
        return Refusal(
            RefusalKind.INVALID, "workflow.scale_words", "The scale needs five different words."
        )
    return None
