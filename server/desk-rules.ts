export function weatherBlocked(_env: Record<string, string | undefined>): boolean {
  return true;
}

export function isWeatherTicker(ticker: string, rules = ""): boolean {
  if (/^KXHIGH/i.test(ticker)) return true;
  return /\b(temperature|highest temperature|daily high)\b/i.test(rules);
}

export function isWeatherRecord(record: {
  tab?: string;
  model?: string;
  market?: { ticker?: string; category?: string; settlement_source?: string };
}): boolean {
  const ticker = record.market?.ticker || "";
  const rules = record.market?.settlement_source || "";
  return record.tab === "Climate and Weather"
    || record.market?.category === "weather"
    || record.model === "weather blend"
    || isWeatherTicker(ticker, rules);
}
