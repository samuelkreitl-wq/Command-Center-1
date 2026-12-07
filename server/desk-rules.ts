/** Weather stays out unless WEATHER_BLOCKED is explicitly turned off. There is no UI switch. */
export function weatherBlocked(env: Record<string, string | undefined>): boolean {
  const value = (env.WEATHER_BLOCKED ?? "true").trim().toLowerCase();
  return value !== "false" && value !== "0" && value !== "off";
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
