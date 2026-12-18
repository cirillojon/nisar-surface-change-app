"""Catalog completeness, issuer identity, fallback and release integrity."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import market_universe as coverage

sys.path.pop(0)


def test_research_seed_covers_catalog():
    seed = json.loads((ROOT / "frontend/public/markets/universe.json").read_bytes())
    d = seed["data"]
    assert seed["version"] == 1 and d.keys() == coverage.INTERVALS.keys()
    for name, keys in coverage.EXPECTED.items():
        assert set(d[name]) == keys
    for key, row in d["listings"].items():
        assert row["symbol"] == coverage.FUTURES.get(key, key)
        assert 20 <= len(row["rows"]) <= 260
        assert coverage.checked(row["rows"]) == row["rows"]
    for row in d["benchmarks"].values():
        assert row["url"].startswith("https://") and row["period"] and row["source"]
        assert len(row["rows"]) > 1
    assert d["benchmarks"]["ethanol"]["source"] == "EIA"
    for r in d["origins"].values():
        assert r["values"]["WORLD"] >= max(r["values"].values())
    assert d["listings"]["B"]["name"].startswith("Barrick")
    assert "GOLD" not in d["listings"]


def test_provider_retains_only_missing_regressed_and_wrong_instruments():
    rows = [[f"2026-01-{day:02}", 4.0] for day in range(1, 24)]
    old = {
        k: {"symbol": k, "rows": rows, "unit": "USD"}
        for k in ("VLO", "ADM", "B", "NTR")
    }
    update = {
        "VLO": dict(old["VLO"], rows=rows + [["2026-01-24", 5.0]]),
        "B": dict(old["B"], symbol="GOLD"),
        "NTR": dict(old["NTR"], rows=rows[:-1]),
    }
    state = {}
    result = coverage.merge("listings", update, old, state)
    assert state["through"]["VLO"] == "2026-01-24"
    for k in ("ADM", "B", "NTR"):
        assert result[k] == old[k] and k in state["retained"]


def test_annual_reports_use_full_fiscal_period_and_same_filing_and_currency():
    def value(n, currency="USD", **extra):
        point = {
            "val": n,
            "start": "2025-01-01",
            "end": "2025-12-31",
            "accn": "report",
            "filed": "2026-02-09",
            "form": "10-K",
            "fp": "FY",
        }
        return {"units": {currency: [point | extra]}}

    doc = {
        "facts": {
            "us-gaap": {
                "Revenues": value(100),
                "RevenueFromContractWithCustomerExcludingAssessedTax": value(35),
                "NetIncomeLoss": value(6, start="2025-10-01"),
                "ProfitLoss": value(10, currency="GBP"),
                "EarningsPerShareDiluted": value(
                    20, currency="USD/shares", filed="2027-02-14"
                ),
            }
        }
    }
    (report,) = coverage.annual_reports(doc)
    assert report["revenue"] == 100 and "income" not in report and "eps" not in report
    (report,) = coverage.annual_reports(
        {
            "facts": {
                "us-gaap": {},
                "ifrs-full": {
                    "Revenue": value(230),
                    "ProfitLossAttributableToOwnersOfParent": value(14),
                },
            }
        }
    )
    assert report["income"] == 14 and report["revenue"] == 230
