from dataclasses import replace
from uuid import uuid7

from titlecrm.core.refusal import RefusalKind
from titlecrm.modules.company.rules import WorkflowDraft, check_workflow

STAGES = ("search", "search_qc", "typing", "typing_qc", "rts")
WAITS = ("hold", "doc_req", "clarification", "eff_date", "fee_approval")
NAMES = {"hold": "Hold", "doc_req": "Doc Req"}
DEPARTMENTS = {stage: uuid7() for stage in STAGES}
LIVE = frozenset(DEPARTMENTS.values())
SAVED = WorkflowDraft(
    statuses=frozenset(WAITS),
    waits=frozenset((s, st, "holder") for s in WAITS for st in ("search", "search_qc")),
    access=frozenset((st, DEPARTMENTS[st], "works") for st in STAGES),
    scale=("Critical", "Non critical", "MIS", "Average", "Good"),
)


def code_of(draft: WorkflowDraft) -> str | None:
    found = check_workflow(draft, SAVED, STAGES, NAMES, LIVE)
    return None if found is None else found.code


def test_the_saved_workflow_passes() -> None:
    assert code_of(SAVED) is None


def test_a_missing_status_is_refused_by_name() -> None:
    found = check_workflow(
        replace(SAVED, statuses=SAVED.statuses - {"hold"}), SAVED, STAGES, NAMES, LIVE
    )
    assert found is not None
    assert (found.kind, found.code) == (RefusalKind.INVALID, "workflow.no_delete")
    assert found.detail == "Hold is missing; retire a status instead of removing it."


def test_a_cell_on_a_status_that_is_not_waiting_is_refused() -> None:
    draft = replace(SAVED, waits=SAVED.waits | {("search", "typing", "holder")})
    assert code_of(draft) == "workflow.not_waiting_status"


def test_a_new_status_is_refused() -> None:
    draft = replace(SAVED, statuses=SAVED.statuses | {"lunch"})
    assert code_of(draft) == "workflow.not_waiting_status"


def test_a_stage_nobody_works_is_refused_by_name() -> None:
    draft = replace(
        SAVED,
        access=frozenset(a for a in SAVED.access if a[0] != "typing_qc")
        | {("typing_qc", DEPARTMENTS["typing"], "sees")},
    )
    found = check_workflow(draft, SAVED, STAGES, NAMES, LIVE)
    assert found is not None
    assert found.code == "workflow.stage_unworked"
    assert found.detail == "Typing QC needs at least one department that works it."


def test_the_scale_needs_five_different_words() -> None:
    draft = replace(SAVED, scale=("Critical", "critical ", "MIS", "Average", "Good"))
    assert code_of(draft) == "workflow.scale_words"


def test_refusals_come_in_order() -> None:
    draft = WorkflowDraft(
        statuses=frozenset(),
        waits=frozenset({("search", "typing", "holder")}),
        access=frozenset(),
        scale=("a",) * 5,
    )
    assert code_of(draft) == "workflow.no_delete"
    assert code_of(replace(draft, statuses=SAVED.statuses)) == "workflow.not_waiting_status"
    assert code_of(replace(draft, statuses=SAVED.statuses, waits=frozenset())) == (
        "workflow.stage_unworked"
    )


def test_retiring_and_reactivating_is_allowed() -> None:
    moved = replace(
        SAVED,
        waits=frozenset(w for w in SAVED.waits if w[0] != "hold")
        | {("hold", "typing", "department")},
        access=SAVED.access | {("search", DEPARTMENTS["search_qc"], "sees")},
        scale=("Bad", "Poor", "Fair", "Fine", "Great"),
    )
    assert code_of(moved) is None
    assert check_workflow(SAVED, moved, STAGES, NAMES, LIVE) is None


def test_a_retired_department_does_not_work_a_stage() -> None:
    retired = uuid7()
    draft = replace(
        SAVED,
        access=frozenset(a for a in SAVED.access if a[0] != "rts") | {("rts", retired, "works")},
    )
    found = check_workflow(draft, SAVED, STAGES, NAMES, LIVE)
    assert found is not None
    assert found.detail == "RTS needs at least one department that works it."
