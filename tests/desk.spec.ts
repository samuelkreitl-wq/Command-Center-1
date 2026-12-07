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

const testModules = [
  ["money-desk", "Bitcoin Money Bot", "available", "money-desk"],
  ["sports-betting-analyzer", "Sports Betting Analyzer", "available", "sports-analyzer"],
  ["kalshi", "Kalshi", "available", "kalshi"],
  ["polymarket", "Polymarket", "not-connected", null],
  ["bitcoin-predictor", "Bitcoin Predictor", "not-connected", null],
  ["kalshi-btc-15m-bot", "Kalshi BTC 15M bot", "not-connected", null],
  ["kalshi-capitalizer", "Kalshi Capitalizer", "not-connected", null],
  ["poker-assistant", "Poker Assistant", "planned", null],
  ["palette", "Palette", "planned", null],
  ["creation", "Creation", "available", null],
  ["vessel", "Vessel", "planned", null],
  ["research", "Research", "planned", null],
  ["code-bot", "Code Bot", "planned", null],
].map(([id, name, status, route]) => ({
  id,
  name,
  status,
  purpose: status === "planned" || status === "not-connected" ? "Purpose not yet verified." : "Verified existing application capability.",
  connectionDescription: status === "available" ? "Existing app code is available." : "No connected functionality is claimed.",
  lastVerifiedHealthAt: status === "available" ? new Date().toISOString() : null,
  capabilities: status === "available" ? ["Verified existing app functionality"] : [],
  route,
}));

const testIntegrations = [
  "Grok", "ChatGPT", "Claude", "Replit", "GitHub", "GitLab", "Vercel", "Supabase",
  "Cursor", "Runnable", "Emergent", "Lovable", "DraftKings", "FanDuel", "Underdog",
  "Kalshi", "Polymarket", "The Odds API",
].map((name) => ({
  id: name.toLowerCase().replace(/\W+/g, "-"),
  name,
  status: name === "Replit" ? "hosting-active" : "not-configured",
  detail: name === "Replit" ? "Hosting active; no app-side API connection." : "Not configured in the test app.",
  checkedAt: new Date().toISOString(),
}));

async function mockHourlyForecast(page: Page) {
  const generatedAt = new Date(Date.now() - 5 * 60 * 60_000).toISOString();
  const latestForecast = {
    direction: "SIDEWAYS",
    startPrice: 58731.1,
    predictedPrice: 58757.91,
    predictedLow: 57931.66,
    predictedHigh: 59584.17,
    targetTime: new Date(Date.now() - 4 * 60 * 60_000).toISOString(),
    createdAt: generatedAt,
    mainFactors: ["RSI 48 neutral", "EMA9 below EMA21"],
    dataSource: "Kraken public REST",
  };
  const score = {
    n: 23,
    directionalAccuracy: 0.3478,
    meanAbsoluteErrorPercent: 0.914,
    rangeHitRate: 0.8261,
  };
  await page.route("**/api/desk/hourly-forecast", (route) => route.fulfill({
    json: {
      status: "stale",
      sourceUrl: "https://github.com/samuelkreitl-wq/crypto-hourly-forecaster",
      dashboardUrl: "https://samuelkreitl-wq.github.io/crypto-hourly-forecaster/",
      checkedAt: new Date().toISOString(),
      generatedAt,
      ageMinutes: 300,
      staleAfterMinutes: 90,
      modelVersion: "heuristic-v1",
      assets: ["BTC", "ETH", "SOL", "HYPE"].map((asset) => ({
        asset,
        forecast: latestForecast,
        metrics: { last24Hours: score, last7Days: { ...score, n: 53, directionalAccuracy: 0.2264 } },
      })),
    },
  }));
}

async function mockCommandCenter(page: Page) {
  await page.route("**/api/desk/developer/access", (route) => route.fulfill({ json: { canAccess: true } }));
  await page.route("**/api/desk/developer/diagnostics", (route) => route.fulfill({ status: 503, json: { error: "Diagnostics unavailable in this fixture." } }));
  await page.route("**/api/desk/command-center/status", (route) => route.fulfill({
    json: {
      checkedAt: new Date().toISOString(),
      modules: testModules,
      integrations: testIntegrations,
      architecture: {
        replitHosting: "active",
        persistence: "Existing Money Desk file store for status; browser-local command history.",
        commandProcessor: "Deterministic rules.",
        localGateway: "not-connected",
        localModels: "not-verified",
        paidAi: "optional-not-invoked",
      },
    },
  }));
  await mockHourlyForecast(page);
}

function assertBrowserToken(token: string | undefined): asserts token is string {
  if (!token) throw new Error("Run the application and browser suite with the same DESK_API_TOKEN.");
}

async function openDeveloper(page: Page, area: string) {
  await page.getByRole("navigation", { name: "Operating modes" }).getByRole("button", { name: /Developer Console/ }).click();
  await page.getByRole("navigation", { name: "Developer Console", exact: true }).getByRole("button", { name: area, exact: true }).click();
  await expect(page.getByRole("heading", { name: area, exact: true })).toBeVisible();
}

async function openMoneyDesk(page: Page) {
  await mockCommandCenter(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
}

test("Command Center separates working modules from planned and unconnected entries", async ({ page }) => {
  await mockCommandCenter(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  for (const name of ["Bitcoin Money Bot", "Sports Betting Analyzer", "Kalshi"]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  }
  const finance = page.getByRole("region", { name: "Money Desk modules", exact: true });
  await expect(finance.locator(".ccw-module")).toHaveCount(3);
  await page.locator("details.ccw-planned-drawer > summary").click();
  for (const name of [
    "Polymarket", "Bitcoin Predictor", "Kalshi BTC 15M bot",
    "Kalshi Capitalizer",
  ]) await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  const deskRow = page.locator(".ccw-module").filter({ has: page.getByText("Bitcoin Money Bot", { exact: true }) });
  await expect(deskRow.locator(".ccw-status")).toHaveText("Available");
  const bitcoinRow = page.locator(".ccw-module").filter({ hasText: "Bitcoin Predictor" });
  await expect(bitcoinRow.locator(".ccw-status")).toHaveText("Not connected");
  await bitcoinRow.getByRole("button", { name: "Details" }).click();
  await expect(page.getByRole("heading", { name: "Bitcoin Predictor" })).toBeVisible();
  await expect(page.getByText("No connected functionality is claimed.")).toBeVisible();
  await expect(page.getByText("No capabilities were supplied for this module.")).toBeVisible();
});

test("Money Bot shows the existing hourly forecast and clearly labels stale, weak results", async ({ page }) => {
  await mockCommandCenter(page);
  await page.goto("/");
  const forecast = page.getByRole("region", { name: "Bitcoin hourly forecast", exact: true });
  await expect(forecast.getByRole("heading", { name: "BTC hourly outlook" })).toBeVisible();
  await expect(forecast.getByText("STALE", { exact: true })).toBeVisible();
  await expect(forecast.getByText("Stale forecast — do not treat this as current.")).toBeVisible();
  await expect(forecast.getByText("34.8%", { exact: true })).toBeVisible();
  await expect(forecast.getByText("22.6%", { exact: true })).toBeVisible();
  await forecast.getByRole("button", { name: "ETH", exact: true }).click();
  await expect(forecast.getByText("ETH · heuristic outlook")).toBeVisible();
});

test("User Workspace keeps Bitcoin and Kalshi inside Money Desk", async ({ page }) => {
  await mockCommandCenter(page);
  await page.goto("/");
  const primary = page.getByRole("navigation", { name: "User Workspace", exact: true });
  await expect(primary.getByRole("button")).toHaveText(["Money Desk", "Creation", "Palette · planned", "Vessel · planned"]);
  await expect(primary.getByRole("button", { name: "Money Desk", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(primary.getByRole("button", { name: /Bitcoin|Kalshi/ })).toHaveCount(0);
  const finance = page.getByRole("region", { name: "Money Desk modules", exact: true });
  await expect(finance.getByRole("button", { name: "Open Bitcoin Money Bot", exact: true })).toBeVisible();
  await expect(finance.getByRole("button", { name: "Open Kalshi", exact: true })).toBeVisible();
  await expect(finance.locator(".ccw-module")).toHaveCount(3);
  await page.locator("details.ccw-planned-drawer > summary").click();
  await expect(page.getByRole("region", { name: "Not connected or planned modules", exact: true }).locator(".ccw-module")).toHaveCount(4);
  const plannedDrawer = page.locator("details.ccw-planned-drawer");
  await primary.getByRole("button", { name: "Creation", exact: true }).click();
  await expect(page.getByRole("region", { name: "Creation Bot", exact: true })).toBeVisible();
  await expect(page.getByText(/not therapy/).first()).toBeVisible();
  await expect(page.getByText(/988/).first()).toBeVisible();
  for (const name of ["Vessel", "Palette"]) {
    await primary.getByRole("button", { name: `${name} · planned`, exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.locator(".ccw-module .ccw-status")).toHaveText("Planned");
    await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(0);
    if (await plannedDrawer.getAttribute("open") === null) await plannedDrawer.locator("summary").click();
    await page.getByRole("button", { name: "Details", exact: true }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(page.getByText("No capabilities were supplied for this module.")).toBeVisible();
  }
  await primary.getByRole("button", { name: "Money Desk", exact: true }).click();
  await page.getByRole("region", { name: "Money Bot tools" }).getByRole("button", { name: "Go to Sophia chat", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chat with Sophia", exact: true })).toBeVisible();
  await primary.getByRole("button", { name: "Money Desk", exact: true }).click();
  await mockFeeds(page);
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
});

test("Kalshi keeps its existing destination under Money Bot", async ({ page }) => {
  await mockCommandCenter(page);
  await mockFeeds(page);
  await page.goto("/");
  await page.getByRole("region", { name: "Money Desk modules", exact: true }).getByRole("button", { name: "Open Kalshi", exact: true }).click();
  await expect(page.getByRole("button", { name: "Command Center home", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hourly picks", exact: true })).toHaveClass("active");
  await page.getByRole("button", { name: "Command Center home", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
});

test("live preview serves DocBot and preserves one paper record after reload without sending orders", async ({ page }) => {
  const token = process.env.DESK_API_TOKEN;
  assertBrowserToken(token);
  await page.addInitScript((value) => sessionStorage.setItem("desk_api_token", value), token);
  await mockFeeds(page);
  let orderRequestSent = false;
  page.on("request", (request) => {
    if (request.url().includes("/api/desk/orders")) orderRequestSent = true;
  });
  const statusResponse = page.waitForResponse((response) => response.url().includes("/api/desk/command-center/status"));
  await page.goto("/");
  expect((await statusResponse).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "User Workspace" }).getByRole("button"))
    .toHaveText(["Money Desk", "Creation", "Palette · planned", "Vessel · planned"]);

  await openDeveloper(page, "Logs and Diagnostics");
  await page.getByLabel("Natural-language request").fill("Open the existing Money Desk.");
  const previewResponse = page.waitForResponse((response) => response.url().endsWith("/api/desk/command-center/preview"));
  await page.getByRole("button", { name: "Preview request" }).click();
  expect((await previewResponse).status()).toBe(201);
  await expect(page.getByRole("region", { name: "Command review" }).getByText("This is a request to open the existing Money Desk.")).toBeVisible();
  await page.getByRole("button", { name: "Confirm review" }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeEnabled({ timeout: 15000 });
  await page.getByRole("button", { name: "Record paper YES" }).click();
  await expect(page.getByRole("button", { name: /Paper trade log/ })).toContainText("1");
  await page.getByRole("button", { name: /Paper trade log/ }).click();
  await expect(page.getByRole("cell", { name: "TEST-BTC15M" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("moneyos.btc.trades.v1") ?? "[]").length)).toBe(1);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
  await page.getByRole("button", { name: /Paper trade log/ }).click();
  await expect(page.getByRole("cell", { name: "TEST-BTC15M" })).toBeVisible();
  await page.getByRole("button", { name: "Command Center home", exact: true }).click();
  await openDeveloper(page, "Logs and Diagnostics");
  await expect(page.getByText("Open the existing Money Desk.", { exact: true })).toBeVisible();
  await expect(page.getByText("confirmed", { exact: true })).toBeVisible();
  expect(orderRequestSent).toBe(false);
});

test("System page lists every requested integration and separates hosting from app access", async ({ page }) => {
  await mockCommandCenter(page);
  await page.goto("/");
  await openDeveloper(page, "Integrations");
  for (const name of [
    "Grok", "ChatGPT", "Claude", "Replit", "GitHub", "GitLab", "Vercel", "Supabase",
    "Cursor", "Runnable", "Emergent", "Lovable", "DraftKings", "FanDuel", "Underdog", "Kalshi", "Polymarket",
  ]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  }
  await expect(page.locator(".ccw-integration").filter({ hasText: "Replit" }).locator(".ccw-status")).toHaveText("Hosting active");
  await expect(page.locator(".ccw-integration").filter({ hasText: "GitHub" }).locator(".ccw-status")).toHaveText("Not configured");
  await expect(page.getByText(/not automatically available to this running application/)).toBeVisible();
});

test("Architecture page reports the local gateway as unconnected and models unverified", async ({ page }) => {
  await mockCommandCenter(page);
  await page.goto("/");
  await openDeveloper(page, "System Architecture");
  const cards = page.locator(".ccw-architecture-grid .ccw-architecture-card");
  const gatewayCard = cards.nth(0);
  const modelCard = cards.nth(1);
  await expect(gatewayCard.getByRole("heading", { name: "ThinkPad gateway", exact: true })).toBeVisible();
  await expect(gatewayCard.locator("strong")).toHaveText("Not connected");
  await expect(modelCard.getByRole("heading", { name: "Local models", exact: true })).toBeVisible();
  await expect(modelCard.locator("strong")).toHaveText("Not verified");
});

test("DocBot requires confirmation before opening the existing Money Desk", async ({ page }) => {
  await mockCommandCenter(page);
  const id = "00000000-0000-4000-8000-000000000001";
  const record = {
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    request: "Open the existing Money Desk.",
    interpretation: "This is a request to open the existing Money Desk.",
    proposedAction: "After confirmation, navigate to the existing Money Desk.",
    category: "internal",
    confirmationRequired: true,
    status: "proposed",
    navigationTarget: "money-desk",
  };
  let reviewed: typeof record | null = null;
  await page.route("**/api/desk/command-center/preview", (route) => route.fulfill({ status: 201, json: { command: record } }));
  await page.route(`**/api/desk/command-center/${id}/confirm`, (route) => {
    reviewed = { ...record, status: "confirmed" };
    return route.fulfill({ json: { command: reviewed } });
  });
  await mockFeeds(page);
  await page.goto("/");
  await openDeveloper(page, "Logs and Diagnostics");
  await page.getByRole("button", { name: /Example request/ }).click();
  await page.getByRole("button", { name: "Preview request" }).click();
  await expect(page.getByText("Plain-language interpretation")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm review" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm review" }).click();
  await expect(page.getByRole("heading", { name: "Short-window desk" })).toBeVisible();
  expect(reviewed?.status).toBe("confirmed");
  await page.reload();
  await openDeveloper(page, "Logs and Diagnostics");
  await expect(page.getByText("1 in this browser")).toBeVisible();
  await expect(page.getByText("Open the existing Money Desk.", { exact: true })).toBeVisible();
});

test("DocBot records external requests as blocked and sends no order", async ({ page }) => {
  await mockCommandCenter(page);
  const id = "00000000-0000-4000-8000-000000000002";
  const record = {
    id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    request: "Connect to GitHub",
    interpretation: "This request would require changing or contacting an external service.",
    proposedAction: "No external action is available through DocBot.",
    category: "external",
    confirmationRequired: true,
    status: "proposed",
    navigationTarget: null,
  };
  let orderRequest = false;
  page.on("request", (request) => {
    if (request.url().includes("/api/desk/orders")) orderRequest = true;
  });
  await page.route("**/api/desk/command-center/preview", (route) => route.fulfill({ status: 201, json: { command: record } }));
  await page.route(`**/api/desk/command-center/${id}/confirm`, (route) => route.fulfill({
    json: { command: { ...record, status: "blocked", resolutionNote: "No external action was executed." } },
  }));
  await page.goto("/");
  await openDeveloper(page, "Logs and Diagnostics");
  await page.getByLabel("Natural-language request").fill("Connect to GitHub");
  await page.getByRole("button", { name: "Preview request" }).click();
  await expect(page.getByText(/DocBot cannot execute external or financial requests/)).toBeVisible();
  await page.getByRole("button", { name: "Confirm review" }).click();
  await expect(page.getByRole("region", { name: "Command review" }).locator('.ccw-tag[data-state="blocked"]')).toBeVisible();
  expect(orderRequest).toBe(false);
});

test("Command Center fits a phone viewport without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockCommandCenter(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  await page.locator("details.ccw-planned-drawer > summary").click();
  await expect(page.getByText("Bitcoin Predictor", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test("Money Desk remains accessible from shared navigation and Command Center home", async ({ page }) => {
  await mockFeeds(page);
  await openMoneyDesk(page);
  await expect(page.getByRole("button", { name: "Lock this call" })).toBeEnabled();
  await page.getByRole("button", { name: "Command Center home" }).click();
  await expect(page.getByRole("heading", { name: "Money Desk", exact: true })).toBeVisible();
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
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
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
  await expect(page.getByRole("button", { name: "Locked", exact: true })).toBeDisabled();
  await expect(page.locator(".reference-value")).toHaveText("$79,900.00");
  await page.getByRole("button", { name: /^Journal/ }).click();
  const journalTable = page.locator(".panel").filter({ hasText: "Directional journal" }).locator("tbody tr");
  await expect(journalTable).toHaveCount(1);
  await expect(journalTable).toContainText("UP");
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
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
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
  await expect(page.getByRole("region", { name: "Schedule and call timing" })).toContainText("NO VALID SIGNAL");
  await expect(page.getByRole("button", { name: "Record paper YES" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Lock this call" })).toBeDisabled();
  await expect(page.locator(".metric-value.large")).toHaveText("—");
});

test("dashboard scan action runs research and reports its real result", async ({ page }) => {
  await mockCommandCenter(page);
  await mockFeeds(page);
  await page.route("**/api/desk/scan/latest", (route) => route.fulfill({ json: { empty: true } }));
  await page.route("**/api/desk/scan", (route) => route.fulfill({
    json: {
      finishedAt: new Date().toISOString(),
      pass: [{ id: "pass-1" }],
      watch: [{ id: "watch-1" }, { id: "watch-2" }],
      stale: false,
    },
  }));
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Money Bot workflow" })).toBeVisible();
  const scanResponse = page.waitForResponse((response) => response.url().endsWith("/api/desk/scan") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Run market scan", exact: true }).click();
  expect((await scanResponse).status()).toBe(200);
  const scanMessage = page.getByRole("region", { name: "Next action" }).getByRole("status");
  await expect(scanMessage).toContainText("1 PASS · 2 WATCH");
  await expect(scanMessage).toContainText("no order was sent");
});

test("journal backup restores by adding records and labels manual results unverified", async ({ page }) => {
  await mockCommandCenter(page);
  await mockFeeds(page);
  await page.goto("/");
  await page.getByRole("region", { name: "Money Desk modules", exact: true })
    .getByRole("button", { name: "Open Bitcoin Money Bot", exact: true }).click();
  await page.getByRole("button", { name: /^Journal/ }).click();
  const closedAt = Date.now() - 1000;
  const backup = {
    format: "moneyos-btc-journal",
    version: 1,
    exportedAt: new Date().toISOString(),
    locks: [{
      windowId: "BACKUP-LOCK::2026-11-20T12:15:00.000Z",
      ticker: "BACKUP-LOCK",
      market: "15m",
      lockedCall: "UP",
      confidence: 62,
      lockedAt: closedAt,
      startPx: 80100,
      strike: 80000,
      closeTime: "2026-11-20T12:15:00.000Z",
      openTime: "2026-11-20T12:00:00.000Z",
      action: "LEAN_YES",
      factors: ["Above official strike"],
      settledAt: closedAt,
      outcome: "UP",
      endPx: 80100,
      hit: true,
      postmortem: "Manual result",
    }],
    trades: [{
      id: "backup-paper",
      windowId: "BACKUP-LOCK::2026-11-20T12:15:00.000Z",
      ticker: "BACKUP-LOCK",
      market: "15m",
      mode: "paper",
      side: "YES",
      size: 1,
      entry: 0.4,
      strike: 80000,
      openedAt: closedAt,
      settledAt: closedAt,
      outcome: "UP",
      endPx: 80100,
      pnl: 0.6,
    }],
  };
  await page.getByLabel("Choose Money Bot backup file").setInputFiles({
    name: "money-bot-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(backup)),
  });
  await expect(page.getByRole("status")).toContainText("Restored 2 new records");
  await expect(page.getByRole("button", { name: "Needs Verification", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Needs Verification", exact: true }).click();
  await expect(page.getByRole("cell", { name: "UNVERIFIED · manual" }).first()).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "BACKUP-LOCK" })).toHaveCount(2);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("moneyos.btc.journal.v1") ?? "[]").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("moneyos.btc.trades.v1") ?? "[]").length)).toBe(1);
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

