from enum import StrEnum

from titlecrm.core.refusal import Refusal, RefusalKind


class Stage(StrEnum):
    APPLIED = "applied"
    SCREENED = "screened"
    INTERVIEW = "interview"
    OFFER = "offer"
    VERIFICATION = "verification"
    JOINED = "joined"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


class Employment(StrEnum):
    FULL_TIME = "full_time"
    PART_TIME = "part_time"
    CONTRACT = "contract"
    INTERN = "intern"


class OpeningStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


PIPELINE = (
    Stage.APPLIED,
    Stage.SCREENED,
    Stage.INTERVIEW,
    Stage.OFFER,
    Stage.VERIFICATION,
    Stage.JOINED,
)
CLOSED_OUT = (Stage.REJECTED, Stage.WITHDRAWN)


def next_stage(stage: Stage) -> Stage | None:
    if stage not in PIPELINE:
        return None
    index = PIPELINE.index(stage) + 1
    return PIPELINE[index] if index < len(PIPELINE) else None


def advance(stage: Stage, opening: OpeningStatus) -> Stage | Refusal:
    target = next_stage(stage)
    if target is None:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.no_next",
            f"A candidate who is {stage.value} cannot move on.",
        )
    if target is Stage.JOINED:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.use_join",
            "Joining creates a staff record: use Mark joined.",
        )
    if opening is OpeningStatus.CLOSED:
        return Refusal(
            RefusalKind.CONFLICT, "recruitment.opening_closed", "This opening is closed."
        )
    return target


def check_join(stage: Stage, opening: OpeningStatus, filled: int, seats: int) -> Refusal | None:
    if stage is Stage.JOINED:
        return Refusal(
            RefusalKind.CONFLICT, "recruitment.already_joined", "This candidate has already joined."
        )
    if stage is not Stage.VERIFICATION:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.not_verified",
            f"Only a candidate who has passed verification can join: this one is {stage.value}.",
        )
    if opening is OpeningStatus.CLOSED or filled >= seats:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.no_seat",
            "Every seat on this opening is filled or the opening is closed.",
        )
    return None


def move_back(stage: Stage) -> Stage | Refusal:
    if stage not in PIPELINE or stage is Stage.JOINED:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.cannot_move_back",
            f"A candidate who is {stage.value} cannot move back.",
        )
    index = PIPELINE.index(stage)
    if index == 0:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.no_previous",
            f"A candidate at {stage.value} is at the first stage.",
        )
    return PIPELINE[index - 1]


def _check_close(stage: Stage, code: str, verb: str) -> Refusal | None:
    if stage is Stage.JOINED or stage in CLOSED_OUT:
        return Refusal(
            RefusalKind.CONFLICT, code, f"A candidate who is {stage.value} cannot be {verb}."
        )
    return None


def check_reject(stage: Stage) -> Refusal | None:
    return _check_close(stage, "recruitment.cannot_reject", "rejected")


def check_withdraw(stage: Stage) -> Refusal | None:
    return _check_close(stage, "recruitment.cannot_withdraw", "marked withdrawn")


def check_reopen(stage: Stage) -> Refusal | None:
    if stage not in CLOSED_OUT:
        return Refusal(
            RefusalKind.CONFLICT,
            "recruitment.not_rejected",
            "Only a rejected or withdrawn candidate can be brought back.",
        )
    return None


def reopen_at(left: Stage | None) -> Stage:
    return left if left in PIPELINE and left is not Stage.JOINED else Stage.APPLIED
