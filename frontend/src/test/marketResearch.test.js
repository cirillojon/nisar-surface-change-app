import { describe, it, expect } from "vitest";
import { priorReading, atObservation, signalCatalog } from "../workspace/markets/deskModel.js";
import {
  dailyMove,
  fundReturns,
  isResearchHome,
  storyWindow,
  searchMarkets,
  indexEntries,
  tableGroup,
  contractRoute,
  observationPrices,
  status,
  compareRows,
  replayStats,
  hour,
} from "../workspace/markets/research.js";
import { marketLink } from "../services/marketLink.js";
describe("Markets research", () => {
  it("keeps subject links distinct from a cross-market home with a remembered map commodity", () => {
    const home = (query) => isResearchHome(new URLSearchParams(query));
    expect(home("space=research")).toBe(true);
    expect(home("space=research&group=funds&sub=63")).toBe(true);
    expect(home("space=research&commodity=copper&studyMode=home")).toBe(true);
    for (const key of [
      "commodity=oil",
      "focus=SPY",
      "studyMode=following",
      "event=francine",
      "desk=markets",
      "studyMode=price",
    ]) {
      expect(home("space=research&" + key)).toBe(false);
    }
    expect(home("space=briefing&studyMode=home")).toBe(false);
  });
  it("rebases funds on shared positive closes, without filling missing dates or invalid quotes", () => {
    const { dates, lines } = fundReturns(
      {
        SPY: [
          ["a", 58],
          ["b", 10],
          ["c", 8],
          ["d", 12],
          ["e", 15],
          ["f", 13],
        ],
        QQQ: [
          ["a", 45],
          ["b", 20],
          ["c", null],
          ["d", 18],
          ["e", 0],
        ],
        XLE: [["d", 4]],
      },
      2,
    );
    expect(dates).toEqual(["b", "d"]);
    expect(lines).toEqual([
      { key: "SPY", moves: [0, 20] },
      { key: "QQQ", moves: [0, -10] },
    ]);
    expect(fundReturns(undefined, 21)).toEqual({ dates: [], lines: [] });
  });
  it("uses actual frequencies and skips missing year-over-year months", () => {
    const s = [
      ["2025-01-01", 1],
      ["2026-01-01", 2],
      ["2026-02-01", 3],
    ];
    expect(priorReading("CPIAUCSL", s, 1)).toBe(1);
    expect(priorReading("CUSR0000SAF11", s)).toBeUndefined();
    for (const key of ["COPX", "CEG", "CVX"]) expect(priorReading(key, s)).toBe(2);
  });
  it("uses the earlier four weeks at the selected week", () => {
    const weekly = Array.from({ length: 12 }, (_, i) => [
      new Date(Date.UTC(2026, 0, 1 + i * 7)).toISOString().slice(0, 10),
      i * 10,
      i,
    ]);
    const signal = signalCatalog({ inspections: { soybeans: weekly } }).chinaFlow;
    const s = atObservation(signal, weekly[7][0]);
    expect(s.compare).toBe(6);
    expect(s.value).toBe(22);
    expect(s.label).toBe("22 t");
    expect(s.window.now.day).toBe(weekly[7][0]);
    expect(s.series).toHaveLength(1);
  });
  it("intersects dates before rebasing", () => {
    expect(
      compareRows(
        [
          ["1", 80],
          ["2", 100],
          ["3", 90],
        ],
        [
          ["2", 10],
          ["3", 15],
        ],
      ),
    ).toEqual([
      ["2", 0, 0, 100, 10],
      ["3", -10, 50, 90, 15],
    ]);
  });
  it("never fills a missing final hour", () => {
    const w = {
      bars: [
        [0, 20],
        [hour, 21],
      ],
      end: 3 * hour,
      close: 10,
      reopen: 9,
    };
    expect(replayStats(w)).toEqual({ future: -10, perp: null });
    expect(replayStats({ ...w, end: 2 * hour }).perp).toBe(5);
  });
  it("gates stale, missing, wide and rolling markets independently", () => {
    const t = 1000000;
    const row = {
      price: 100,
      ask: 100.01,
      bid: 100,
      bidSize: 2,
      askSize: 3,
      bookAt: t,
      contextAt: t,
      tradeAt: t,
    };
    const board = { verified: t, asOf: t, quotes: { x: row } };
    expect(status(board, "x", t)).toBe("");
    expect(status(board, "absent", t)).toBeTruthy();
    expect(status(board, "x", t + 20000)).toBeTruthy();
    for (const patch of [
      { tradeAt: 1 },
      { bookAt: 1 },
      { month: "Roll" },
      { ask: 110 },
      { bid: 0 },
      { askSize: 0 },
    ])
      expect(status({ ...board, quotes: { x: { ...row, ...patch } } }, "x", t)).toBeTruthy();
  });
  it("restores the research context without device-only thresholds", () => {
    const url = marketLink("?space=research&weekend=2026-12-04&contract=xyz:CL&vs=RIO&threshold=2");
    expect(url).toContain("space=research");
    expect(url).toContain("vs=RIO");
    expect(url).not.toContain("threshold");
  });
});
describe("Research navigation and dated evidence", () => {
  it("keeps the venue contract separate from its geographic parent", () => {
    expect(contractRoute("xyz:CL")).toMatchObject({
      commodity: "oil",
      contract: "xyz:CL",
      focus: null,
      studyMode: "perp",
    });
    expect(contractRoute("xyz:NVDA")).toMatchObject({ focus: "NVDA", desk: "markets" });
    expect(contractRoute("xyz:UNKNOWN")).toEqual({});
    const v = { params: new URLSearchParams(), model: { catalog: {} }, records: {} };
    expect(tableGroup({ ...v, focus: "COPX" })).toBe("funds");
    expect(tableGroup({ ...v, params: new URLSearchParams("contract=xyz:CL") })).toBe("perps");
  });
  it("matches both observation endpoints to distinct prior sessions, including month ends", () => {
    const r = { previousDay: "2026-01", day: "2026-02", change: 4 };
    const p = [
      ["2026-01-30", 100],
      ["2026-02-27", 110],
      ["2026-03-02", 140],
    ];
    expect(observationPrices(p, r)).toEqual(p.slice(0, 2));
    expect(observationPrices(p, { ...r, change: null })).toEqual([]);
    expect(observationPrices(p, { ...r, day: "2026-01-31", previousDay: "2026-01-30" })).toEqual([]);
  });
  it("requires a full session after a story and rejects stale pairs", () => {
    const p = [
      ["2026-11-10", 29],
      ["2026-12-03", 30],
      ["2026-12-04", 31],
      ["2026-12-07", 32],
    ];
    const event = { at: "2026-12-04T23:59Z" };
    expect(storyWindow(p, event)).toMatchObject({ before: p[1], after: p[3], rows: p.slice(1) });
    expect(storyWindow(p.slice(0, 3), event).after).toBeUndefined();
  });
  it("only compares hourly closes exactly 24 hours apart when the last hour is complete and fresh", () => {
    const bars = [
      [0, 50],
      [hour, 65],
      [24 * hour, 60],
    ];
    expect(dailyMove(bars, 25 * hour)).toBe(20);
    expect(dailyMove(bars.slice(1), 25 * hour)).toBeNull();
    expect(dailyMove(bars, 27 * hour)).toBeNull();
    expect(dailyMove(bars, 24 * hour)).toBeNull();
  });
  it("ranks benchmark and ticker hits and never matches every country through the commodity", () => {
    const v = {
      id: "gas",
      space: "research",
      records: { strips: { gas: { curve: [["2027-02", "NGG27.NYM", 3]] } } },
      model: { catalog: {}, plants: {}, news: [] },
    };
    const index = indexEntries(v);
    for (const query of ["NG", "Henry Hub", "natural gas"]) {
      const first = searchMarkets(index, query).slice(0, 4);
      expect(first.some((r) => r.kind.startsWith("Future"))).toBe(true);
      expect(first.some((r) => r.patch.contract === "xyz:MSFT")).toBe(false);
      expect(first.some((r) => r.kind.startsWith("Commodity"))).toBe(true);
      expect(first.some((r) => r.kind.startsWith("Perp"))).toBe(true);
    }
    expect(searchMarkets(index, "NG")[0].patch.commodity).toBe("gas");
    expect(searchMarkets(index, "Henry Hub")[0].patch.commodity).toBe("gas");
    expect(searchMarkets(index, "NGG27")[0].patch.maturity).toBe("2027-02");
    expect(searchMarkets(index, "natural gas").some((r) => r.kind.startsWith("Country"))).toBe(false);
    expect(searchMarkets(index, "BHP")[0].patch.focus).toBe("BHP");
    expect(indexEntries(v, false).some((r) => r.kind.startsWith("Perp"))).toBe(false);
  });
});
