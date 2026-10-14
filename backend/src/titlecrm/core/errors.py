from collections.abc import Mapping, Sequence
from http import HTTPStatus
from typing import Self

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException

from titlecrm.core.headers import CONTENT_SECURITY_POLICY, SECURITY_HEADERS
from titlecrm.core.refusal import Refusal, RefusalKind


class Problem(Exception):
    status = HTTPStatus.INTERNAL_SERVER_ERROR
    subject: str | None = None

    def __init__(
        self,
        code: str,
        detail: str,
        *,
        fields: Mapping[str, str] | None = None,
        confirm: Sequence[str] = (),
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.fields = dict(fields or {})
        self.confirm = list(confirm)
        self.headers = dict(headers or {})


class Unauthorized(Problem):
    status = HTTPStatus.UNAUTHORIZED


class Forbidden(Problem):
    status = HTTPStatus.FORBIDDEN

    def about(self, subject: str) -> Self:
        self.subject = subject
        return self


class NotFound(Problem):
    status = HTTPStatus.NOT_FOUND


class Conflict(Problem):
    status = HTTPStatus.CONFLICT


class Gone(Problem):
    status = HTTPStatus.GONE


class Invalid(Problem):
    status = HTTPStatus.UNPROCESSABLE_CONTENT


class TooLarge(Problem):
    status = HTTPStatus.CONTENT_TOO_LARGE


class TooMany(Problem):
    status = HTTPStatus.TOO_MANY_REQUESTS


class NotReady(Problem):
    status = HTTPStatus.SERVICE_UNAVAILABLE


_BY_KIND: dict[RefusalKind, type[Problem]] = {
    RefusalKind.FORBIDDEN: Forbidden,
    RefusalKind.NOT_FOUND: NotFound,
    RefusalKind.CONFLICT: Conflict,
    RefusalKind.INVALID: Invalid,
}


def refused(refusal: Refusal) -> Problem:
    return _BY_KIND[refusal.kind](refusal.code, refusal.detail)


def problem_response(
    request: Request,
    status: HTTPStatus,
    error: Problem,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    rid: str | None = getattr(request.state, "request_id", None)
    return JSONResponse(
        {
            "type": f"/problems/{status.phrase.lower().replace(' ', '-')}",
            "title": status.phrase,
            "status": status.value,
            "detail": error.detail,
            "instance": request.url.path,
            "code": error.code,
            "request_id": rid,
            "fields": error.fields,
            "confirm": error.confirm,
        },
        status_code=status.value,
        media_type="application/problem+json",
        headers={
            **SECURITY_HEADERS,
            "content-security-policy": CONTENT_SECURITY_POLICY,
            **(headers or {}),
            **({"x-request-id": rid} if rid else {}),
        },
    )


BUSY = {"55P03", "40P01"}
PROBLEM_RESPONSES: dict[int | str, dict[str, object]] = {
    status.value: {
        "description": status.phrase,
        "content": {
            "application/problem+json": {
                "schema": {"$ref": "#/components/schemas/ProblemOut"},
            }
        },
    }
    for status in (
        HTTPStatus.BAD_REQUEST,
        HTTPStatus.UNAUTHORIZED,
        HTTPStatus.FORBIDDEN,
        HTTPStatus.NOT_FOUND,
        HTTPStatus.CONFLICT,
        HTTPStatus.GONE,
        HTTPStatus.CONTENT_TOO_LARGE,
        HTTPStatus.UNPROCESSABLE_CONTENT,
        HTTPStatus.TOO_MANY_REQUESTS,
        HTTPStatus.INTERNAL_SERVER_ERROR,
    )
}


def install_problem_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def on_problem(request: Request, exc: Problem) -> JSONResponse:
        return problem_response(request, exc.status, exc, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def on_invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        fields = {".".join(map(str, error["loc"])): error["msg"] for error in exc.errors()}
        detail = "Some fields are not valid; each one names what it needs."
        return problem_response(request, Invalid.status, Invalid("invalid", detail, fields=fields))

    @app.exception_handler(HTTPException)
    async def on_http(request: Request, exc: HTTPException) -> JSONResponse:
        status = HTTPStatus(exc.status_code)
        code = status.phrase.lower().replace(" ", "_")
        return problem_response(request, status, Problem(code, exc.detail), exc.headers)

    @app.exception_handler(DBAPIError)
    async def on_database(request: Request, exc: DBAPIError) -> JSONResponse:
        if getattr(exc.orig, "sqlstate", None) in BUSY:
            detail = "Someone else is changing this right now; try again in a moment."
            return problem_response(request, Conflict.status, Conflict("busy", detail))
        raise exc

    @app.exception_handler(Exception)
    async def on_crash(request: Request, exc: Exception) -> JSONResponse:
        detail = "Something went wrong on our side. Quote the request id to support."
        return problem_response(request, Problem.status, Problem("server_error", detail))
