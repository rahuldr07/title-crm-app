from uuid import uuid7

from titlecrm.modules.assignment.loading import QC_PAIRS, facts_of
from titlecrm.modules.company import StageAccessFact
from titlecrm.modules.staff import PlacementRoster
from titlecrm.modules.staff.queries import RosterDepartment

STAGES = ("search", "search_qc", "typing", "typing_qc", "rts")
DEPARTMENTS = {code: RosterDepartment(uuid7(), code, code.title(), True, None) for code in STAGES}
ROSTER = PlacementRoster(people=(), departments=tuple(DEPARTMENTS.values()))
WORKS = [StageAccessFact(code, DEPARTMENTS[code].id, "works") for code in STAGES]
SEED_SEES = [
    StageAccessFact("search", DEPARTMENTS["search_qc"].id, "sees"),
    StageAccessFact("typing", DEPARTMENTS["typing_qc"].id, "sees"),
]


def test_the_seed_pairs_each_qc_stage_with_the_stage_it_checks() -> None:
    assert facts_of([*WORKS, *SEED_SEES], ROSTER).pairs == QC_PAIRS


def test_extra_sees_cells_change_no_pair() -> None:
    extra = [
        StageAccessFact("rts", DEPARTMENTS["search_qc"].id, "sees"),
        StageAccessFact("search", DEPARTMENTS["typing_qc"].id, "sees"),
        StageAccessFact("search", DEPARTMENTS["typing"].id, "sees"),
    ]
    assert facts_of([*WORKS, *SEED_SEES, *extra], ROSTER).pairs == {
        "search_qc": "search",
        "typing_qc": "typing",
    }
