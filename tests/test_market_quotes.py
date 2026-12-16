import json
from datetime import datetime, timezone

import pytest

from app import market_quotes as mq


def test_quote_allowlist_and_outage(client, monkeypatch):
    def outage(symbol):
        raise mq.requests.Timeout()
    monkeypatch.setattr(mq, "_CACHE", {})
    monkeypatch.setattr(mq, "fetch", outage)
    assert client.get("/api/markets/not-a-market").status_code == 404
    for slug in mq.SYMBOLS:
        response = client.get("/api/markets/"+slug)
        assert response.status_code == 200
        data = response.get_json()
        assert data["cached"] and data["symbol"] == mq.SYMBOLS[slug]
        assert len(data["points"]) > 500
        dates = [d for d,_ in data["points"]]
        assert sorted(set(dates)) == dates
    prices = dict(client.get("/api/markets/sugar").get_json()["points"])
    assert prices["2024-08-23"] == 18.39
    assert prices["2024-08-26"] == 19.04


def test_provider_uses_exchange_date_and_deduplicates():
    stamp = int(datetime(2024, 8, 27, 1, tzinfo=timezone.utc).timestamp())
    result = {"meta":{"symbol":"SB=F","regularMarketTime":stamp,"regularMarketPrice":19.04},
              "timestamp":[stamp-3*86400,stamp-86400,stamp],
              "indicators":{"quote":[{"close":[18.39,None,19]}]}}
    raw = json.dumps({"chart":{"result":[result]}})
    assert mq.parse("SB", raw)["points"] == [("2024-08-23",18.39),("2024-08-26",19.04)]
    with pytest.raises(ValueError):
        mq.parse("KC",raw)


def test_chinese_contracts_keep_session_date():
    data = mq.parse("P0",'var x=([{"d":"2026-05-21","c":"8800"},{"d":"2026-05-22","c":"8900"}]);')
    assert data["asOf"] is None
    assert data["points"][-1] == ("2026-05-22", 8900)
