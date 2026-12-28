"""The Practical 11 and 12 cases (see practical_runner.py), run as part of the normal test suite."""
import pytest
from practical_runner import run_all


@pytest.fixture(scope="module")
def results(client):          # `client` makes sure the seeded test database exists
    return run_all()


@pytest.mark.parametrize("group", ["UT", "IT", "WB", "FT", "EP", "BVA", "RT"])
def test_practical_group_passes(results, group):
    failed = [(r["id"], r["expected"], r["actual"]) for r in results[group] if r["status"] != "Pass"]
    assert not failed, failed
