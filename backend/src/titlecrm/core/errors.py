from collections.abc import Mapping, Sequence
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from starlette.exceptions import HTTPException

from titlecrm.core.middleware import request_id
from titlecrm.core.refusal import Refusal, RefusalKind


class Problem(Exception):
    status = HTTPStatus.INTERNAL_SERVER_ERROR

    def __init__(
        self,
        code: str,
        detail: str,
        *,
        fields: Mapping[str, str] | None = None,
        confirm: Sequence[str] = (),
    ) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.fields = dict(fields or {})
        self.confirm = list(confirm)


class Unauthorized(Problem):
    status = HTTPStatus.UNAUTHORIZED


class Forbidden(Problem):
    status = HTTPStatus.FORBIDDEN


class NotFound(Problem):
    status = HTTPStatus.NOT_FOUND


class Conflict(Problem):
    status = HTTPStatus.CONFLICT


class Invalid(Problem):
    status = HTTPStatus.UNPROCESSABLE_CONTENT


_BY_KIND: dict[RefusalKind, type[Problem]] = {
    RefusalKind.FORBIDDEN: Forbidden,
    RefusalKind.NOT_FOUND: NotFound,
    RefusalKind.CONFLICT: Conflict,
    RefusalKind.INVALID: Invalid,
}


def refused(refusal: Refusal) -> Problem:
    return _BY_KIND[refusal.kind](refusal.code, refusal.detail)


def _response(
    request: Request,
    status: HTTPStatus,
    error: Problem,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    rid = request_id(request)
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
        headers={**(headers or {}), **({"x-request-id": rid} if rid else {})},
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
        HTTPStatus.UNPROCESSABLE_CONTENT,
        HTTPStatus.INTERNAL_SERVER_ERROR,
    )
}


def install_problem_handlers(app: FastAPI) -> None:
    @app.exception_handler(Problem)
    async def on_problem(request: Request, exc: Problem) -> JSONResponse:
        return _response(request, exc.status, exc)

    @app.exception_handler(RequestValidationError)
    async def on_invalid(request: Request, exc: RequestValidationError) -> JSONResponse:
        fields = {".".join(map(str, error["loc"])): error["msg"] for error in exc.errors()}
        detail = "Some fields are not valid; each one names what it needs."
        return _response(request, Invalid.status, Invalid("invalid", detail, fields=fields))

    @app.exception_handler(HTTPException)
    async def on_http(request: Request, exc: HTTPException) -> JSONResponse:
        status = HTTPStatus(exc.status_code)
        code = status.phrase.lower().replace(" ", "_")
        return _response(request, status, Problem(code, exc.detail), exc.headers)

    @app.exception_handler(DBAPIError)
    async def on_database(request: Request, exc: DBAPIError) -> JSONResponse:
        if getattr(exc.orig, "sqlstate", None) in BUSY:
            detail = "Someone else is changing this right now; try again in a moment."
            return _response(request, Conflict.status, Conflict("busy", detail))
        raise exc

    @app.exception_handler(Exception)
    async def on_crash(request: Request, exc: Exception) -> JSONResponse:
        detail = "Something went wrong on our side. Quote the request id to support."
        return _response(request, Problem.status, Problem("server_error", detail))
