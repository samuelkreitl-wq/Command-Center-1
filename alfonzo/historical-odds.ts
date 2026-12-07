import { americanToProb } from "../money-os-desk/src/lib/pricing.js";

export type HistoricalQuote = {
  timestamp: string;
  event: string;
  market: string;
  selection: string;
  sportsbook: string;
  americanOdds: number;
};

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"' && quoted && input[index + 1] === '"') {
      field += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(field.trim());
      field = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && input[index + 1] === "\n") index += 1;
      row.push(field.trim());
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  row.push(field.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

function readColumn(row: string[], indexes: Record<string, number>, ...names: string[]): string {
  for (const name of names) {
    const value = row[indexes[name]]?.trim();
    if (value) return value;
  }
  return "";
}

function toAmericanOdds(value: string): number | null {
  const price = Number(value.replace(/[+\s]/g, ""));
  if (!Number.isFinite(price) || price === 0) return null;
  if (price < 0 || price >= 100) return Math.round(price);
  if (price > 1) return price >= 2 ? Math.round((price - 1) * 100) : Math.round(-100 / (price - 1));
  return null;
}

/** Parse a local historical-odds CSV. Nothing is uploaded. */
export function parseHistoricalOddsCsv(text: string): HistoricalQuote[] {
  const [headerRow, ...rows] = parseCsvRows(text);
  if (!headerRow || rows.length === 0) throw new Error("The CSV needs a header row and at least one odds row.");
  const headers = headerRow.map((header) => header.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const indexes = Object.fromEntries(headers.map((header, index) => [header, index]));
  const has = (...keys: string[]) => keys.some((key) => key in indexes);
  const timestampKeys = ["timestamp", "datetime", "snapshot", "snapshottime", "commencetime", "date", "time"];
  const eventKeys = ["event", "game", "matchup", "fixture"];
  const marketKeys = ["market", "marketkey", "bettype"];
  const selectionKeys = ["selection", "outcome", "pick", "team", "participant"];
  const bookKeys = ["sportsbook", "bookmaker", "book", "operator"];
  const priceKeys = ["americanodds", "odds", "price", "americanprice", "decimalodds"];
  const present = (keys: string[]) => has(...keys);
  if (!present(timestampKeys) || !present(marketKeys) || !present(selectionKeys) || !present(bookKeys) || !present(priceKeys)
    || (!present(eventKeys) && !(has("hometeam") && has("awayteam")))) {
    throw new Error("Could not recognize columns. Include timestamp, event or home_team + away_team, market, outcome, bookmaker, and odds/price.");
  }

  const quotes: HistoricalQuote[] = [];
  for (const row of rows) {
    const timestampRaw = readColumn(row, indexes, ...timestampKeys);
    const timestampMs = Date.parse(timestampRaw);
    const event = readColumn(row, indexes, ...eventKeys)
      || `${readColumn(row, indexes, "awayteam")} @ ${readColumn(row, indexes, "hometeam")}`;
    const market = readColumn(row, indexes, ...marketKeys);
    const selection = readColumn(row, indexes, ...selectionKeys);
    const sportsbook = readColumn(row, indexes, ...bookKeys);
    const rawPrice = readColumn(row, indexes, ...priceKeys);
    const americanOdds = toAmericanOdds(rawPrice);
    if (!Number.isFinite(timestampMs) || !event || !market || !selection || !sportsbook || americanOdds === null) continue;
    quotes.push({
      timestamp: new Date(timestampMs).toISOString(),
      event,
      market,
      selection,
      sportsbook,
      americanOdds,
    });
  }

  if (quotes.length === 0) throw new Error("No usable odds rows found. Check timestamps, labels, and American or decimal odds values.");
  if (quotes.length > 50000) throw new Error("This file contains more than 50,000 usable rows. Split it into smaller files and import one at a time.");
  return quotes.sort((first, second) => first.timestamp.localeCompare(second.timestamp));
}

/** Uses the desk's single American-odds conversion. */
export function impliedProbability(americanOdds: number): number {
  const probability = americanToProb(americanOdds);
  if (probability == null) throw new Error("American odds are not usable");
  return probability;
}

export function formatAmericanOdds(americanOdds: number): string {
  return americanOdds > 0 ? `+${americanOdds}` : `${americanOdds}`;
}
