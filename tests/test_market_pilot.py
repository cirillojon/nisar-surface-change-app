from datetime import datetime
from unittest.mock import patch

from scripts import market_pilot as pilot


def test_distinct_roll_and_unknown_month():
    text = """| Instrument | 2026-12-07 to 2026-12-11 |
| --- | --- |
| NATGAS | `F27 to G27` |
| WTIOIL (CL) | `F7 to G7` |
| BRENTOIL | `G7 to H7` |
| COPPER |  |
"""
    rolls = pilot.schedule(text)
    for date, month in [(6, "2027-01"), (13, "2027-02")]:
        day = datetime(2026, 12, date, tzinfo=pilot.ET)
        assert pilot.reference(rolls, "NATGAS", day) == month
        assert pilot.reference(rolls, "CL", day) == month
        assert pilot.reference(rolls, "COPPER", day) == "2027-03"
    assert pilot.reference(
        rolls, "CL", datetime(2026, 12, 10, tzinfo=pilot.ET)
    ).startswith("Roll")
    assert pilot.reference({}, "CL", day) == "Unverified month"
    assert pilot.contract("NATGAS", "2027-02") == "NGG27.NYM"


def test_delisted_prices_are_excluded():
    with patch.object(
        pilot,
        "info",
        side_effect=[
            [None, {"name": "xyz"}],
            (
                {
                    "universe": [
                        {"name": "xyz:CL", "isDelisted": True},
                        {"name": "xyz:GOLD"},
                        {"name": "xyz:NEW"},
                    ]
                },
                [{"markPx": "220"}, {"markPx": "3200"}, {}],
            ),
        ],
    ):
        tracked, listed = pilot.catalog()
        assert list(tracked) == ["xyz:GOLD"]
        assert listed == {"xyz": ["xyz:GOLD", "xyz:NEW"]}


def test_updates_never_refresh_a_trade_or_rewind_the_book():
    row = {}
    pilot.update(
        row, "trades", [{"time": 300, "px": "12"}, {"time": 200, "px": "10"}], 600
    )
    pilot.update(
        row,
        "activeAssetCtx",
        {
            "ctx": {
                "funding": "0.02",
                "openInterest": "150",
                "oraclePx": "13",
                "markPx": "13",
                "dayNtlVlm": "2000",
            }
        },
        800,
    )
    pilot.update(row, "bbo", {"bbo": [{"px": "11", "sz": "8"}, None], "time": 900}, 900)
    pilot.update(row, "bbo", {"bbo": [None, None], "time": 600}, 901)
    assert row["tradeAt"] == 300 and row["price"] == 12
    assert row["mark"] == 13 and row["contextAt"] == 800
    assert row["bid"] == 11 and row["ask"] is None


def test_replay_uses_one_contract_and_keeps_missing_hours():
    start = datetime(2026, 12, 4, 16, tzinfo=pilot.ET)
    t = int(start.timestamp() * 1000)
    end = t + 50 * pilot.HOUR
    rolls = {
        "NATGAS": {"2026-12": ["2026-12-07", "2026-12-11", ["2027-01", "2027-02"]]}
    }
    with patch.object(pilot, "finance", return_value={t: [12, 13], end: [15, 16]}) as f:
        weeks = pilot.replay(
            "NATGAS",
            [[t, 30, 890, 5], [end - pilot.HOUR, 29, 100, 2], [end, 36, 40, 8]],
            rolls,
            datetime(2026, 12, 7, tzinfo=pilot.ET),
            [],
        )
        f.assert_called_once_with("NGF27.NYM")
        assert weeks[0]["close"] == 13 and weeks[0]["reopen"] == 15
        assert weeks[0]["bars"] == [[t, 30, 5], [end - pilot.HOUR, 29, 2]]
