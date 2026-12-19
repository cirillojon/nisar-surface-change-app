// Layout tests need the optional tools even when the runner has no stream or is still backfilling.
export async function mockPilot(page) {
  const t = Date.now();
  const q = {
    price: 4.9718,
    bid: 4.9717,
    ask: 4.9719,
    bidSize: 3,
    askSize: 4,
    bookAt: t,
    contextAt: t,
    tradeAt: t,
  };
  await page.route("**/api/pilot/board", (r) =>
    r.fulfill({
      json: {
        verified: t,
        asOf: t,
        available: {},
        quotes: { "para:10Y": q, "para:2Y": { ...q, tradeAt: t - 24 * 3600000 } },
      },
    }),
  );
  await page.route("**/api/pilot/history", (r) =>
    r.fulfill({
      json: {
        "para:10Y": {
          bars: [
            [t - 25 * 3600000, 5, 1, 1],
            [t - 3600000, 4.9718, 1, 1],
          ],
        },
      },
    }),
  );
}
