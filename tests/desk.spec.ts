import { test, expect, type Page } from "@playwright/test";

// Explicit test fixtures only: the running application never uses sample data.
async function mockFeeds(page: Page, outage = false) {
  const close = new Date(Date.now() + 600000).toISOString();
  await page.route("**/api/kalshi/**", async (route) => {
    const book = route.request().url().includes("orderbook");
    await route.fulfill({ json: book
      ? { orderbook_fp: { yes_dollars: [["0.39", "2"]], no_dollars: [["0.59", "2"]] } }
      : { markets: [{ ticker: "TEST-BTC15M", event_ticker: "TEST", status: "active",
          floor_strike: 80000, close_time: close, yes_ask_dollars: "0.41", no_ask_dollars: "0.61" }] },
    });
  });
  await page.route("**/api/kraken/**", async (route) => {
    if (outage) return route.fulfill({ status: 503, body: "Test feed outage" });
    const ohlc = route.request().url().includes("OHLC");
    await route.fulfill({ json: { error: [], result: ohlc
      ? { XXBTZUSD: Array.from({ length: 30 }, (_, i) => [
          Math.floor(Date.now() / 1000) - (30 - i) * 60,
          80050 + i, 80060 + i, 80040 + i, 80055 + i, 80050 + i, 10, 5,
        ]), last: 1 }
      : { XXBTZUSD: { c: ["80100", "1"], b: ["80099", "1"], a: ["80101", "1"] } },
    } });
  });
}

async function openMoneyDesk(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /One clear command center/ })).toBeVisible();
  await page.getByRole("button", { name: "Open Money Desk" }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
}

test("S3 home reports only verified module health and keeps unlinked entries honest", async ({ page }) => {
  await mockFeeds(page);
  await page.route("**/api/desk/status", (route) => route.fulfill({
    status: 200,
    json: {
      kalshiKey: false,
      approvalPassword: false,
      xai: false,
      odds: false,
      weatherCompany: false,
      assumedBankroll: false,
      scanner: "hourly-et",
    },
  }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /One clear command center/ })).toBeVisible();
  await expect(page.getByText("Local ThinkPad AI", { exact: true })).toBeVisible();
  await expect(page.getByText("Not connected", { exact: true })).toBeVisible();
  await expect(page.getByText("Optional · not invoked")).toBeVisible();
  for (const name of [
    "Money Desk",
    "Bitcoin Predictor",
    "Kalshi BTC 15M bot",
    "Kalshi Capitalizer",
    "Palette",
    "Creation",
    "Vessel",
    "Poker",
    "Sports",
    "Research",
  ]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  }
  const bitcoinRow = page.locator(".s3-module-row").filter({ hasText: "Bitcoin Predictor" });
  await expect(bitcoinRow.locator(".s3-module-state")).toHaveText("Not linked");
  await bitcoinRow.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("heading", { name: "Bitcoin Predictor" })).toBeVisible();
  await expect(page.getByText("Not linked; no health check is available.")).toBeVisible();
  await expect(page.getByText("No capabilities are confirmed for this module. It is not linked and has no verified health timestamp.")).toBeVisible();
  await page.getByRole("button", { name: "Return to S3 home" }).click();
  await expect(page.getByText("Reachable", { exact: true })).toBeVisible();
});

test("Money Desk is Offline only after its health request fails", async ({ page }) => {
  await mockFeeds(page);
  await page.route("**/api/desk/status", (route) => route.fulfill({
    status: 503,
    json: { error: "test outage" },
  }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /One clear command center/ })).toBeVisible();
  const moneyDeskRow = page.locator(".s3-module-row").filter({ hasText: "Money Desk" }).first();
  await expect(moneyDeskRow.locator(".s3-module-state")).toHaveText("Offline");
  await expect(page.getByText("Offline", { exact: true }).first()).toBeVisible();
  await moneyDeskRow.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("heading", { name: "Money Desk" })).toBeVisible();
  await expect(page.locator(".s3-module-state")).toHaveText("Offline");
});

test("S3 home fits a phone viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockFeeds(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /One clear command center/ })).toBeVisible();
  await expect(page.getByText("Bitcoin Predictor", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("Money Desk remains accessible from shared navigation and S3 Home", async ({ page }) => {
  await mockFeeds(page);
  await openMoneyDesk(page);
  await expect(page.getByRole("button", { name: "Lock this call" })).toBeEnabled();
  await page.getByRole("button", { name: "S3 Home" }).click();
  await expect(page.getByRole("heading", { name: /One clear command center/ })).toBeVisible();
  await page.getByRole("button", { name: "Open Money Desk" }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
});

test("lock, paper entry, reference and records survive refresh", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", error => browserErrors.push(error.message));
  await mockFeeds(page);
  await openMoneyDesk(page);
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lock this call" })).toBeEnabled();
  await page.getByRole("button", { name: "Lock this call" }).click();
  await expect(page.getByRole("button", { name: "Locked", exact: true })).toBeDisabled();
  await page.getByLabel("Custom reference price").fill("79900");
  await page.getByRole("button", { name: "Save level" }).click();
  await expect(page.locator(".reference-value")).toHaveText("$79,900.00");
  await page.getByLabel("Contracts", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Record paper YES" }).click();
  await page.getByRole("button", { name: /^Paper trade log/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("Open");
  await page.reload();
  await page.getByRole("button", { name: "Open Money Desk" }).click();
  await expect(page.getByRole("button", { name: "Locked", exact: true })).toBeDisabled();
  await expect(page.locator(".reference-value")).toHaveText("$79,900.00");
  await page.getByRole("button", { name: /^Journal/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("UP");
  await page.getByRole("button", { name: /^Paper trade log/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(browserErrors).toEqual([]);
});

test("manual settlement of an expired miss blocks new paper entries", async ({ page }) => {
  await mockFeeds(page);
  await openMoneyDesk(page);
  await page.evaluate(() => {
    const closeTime = new Date(Date.now() - 60000).toISOString();
    const windowId = `EXPIRED::${closeTime}`;
    localStorage.setItem("moneyos.btc.journal.v1", JSON.stringify([{
      windowId, ticker: "EXPIRED", market: "15m", lockedCall: "UP", confidence: 70,
      lockedAt: Date.now() - 900000, startPx: 80100, strike: 80000,
      closeTime, action: "WATCH", factors: [],
    }]));
    localStorage.setItem("moneyos.btc.trades.v1", JSON.stringify([{
      id: "test-paper", windowId, ticker: "EXPIRED", market: "15m", mode: "paper",
      side: "YES", size: 2, entry: 0.4, strike: 80000, openedAt: Date.now() - 900000,
    }]));
  });
  await page.reload();
  await page.getByRole("button", { name: "Open Money Desk" }).click();
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeEnabled();
  await page.getByLabel("Historical window").selectOption({ index: 1 });
  await page.getByLabel("Final price", { exact: true }).fill("79900");
  await page.getByRole("button", { name: "Settle manually" }).click();
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeDisabled();
  await expect(page.locator(".evidence-meta")).toContainText("0 correct calls");
  await page.getByRole("button", { name: /^Paper trade log/ }).click();
  await expect(page.locator("tbody tr")).toContainText("Settled");
  await expect(page.locator("tbody tr")).toContainText("-0.80");
});

test("feed errors disable actions without replacing prices with fake values", async ({ page }) => {
  await mockFeeds(page, true);
  await openMoneyDesk(page);
  await expect(page.getByRole("alert")).toContainText("Kraken HTTP 503");
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Lock this call" })).toBeDisabled();
  await expect(page.locator(".metric-value.large")).toHaveText("—");
});

test("phone layout fits the viewport and can open its journal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockFeeds(page);
  await openMoneyDesk(page);
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeEnabled();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.getByRole("button", { name: /^Journal/ }).click();
  await expect(page.getByText("No directional calls have been locked yet.")).toBeVisible();
});

