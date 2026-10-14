import pytest

from tests.payroll.conftest import Payroll, Served, payroll, served

__all__ = ["Payroll", "Served", "payroll", "served"]


@pytest.fixture(autouse=True)
def keyed(served: Served) -> None:
    return None
