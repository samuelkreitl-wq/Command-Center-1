import app from "./app";
import { logger } from "./lib/logger";
import { startBitcoinForecastingCollector } from "./lib/bitcoin-forecasting";
import { startBitcoinEventMarketCollector } from "./lib/bitcoin-event-markets";
import { startBitcoinPaperEngine } from "./lib/bitcoin-paper-engine";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  startBitcoinEventMarketCollector();
  startBitcoinPaperEngine();
  startBitcoinForecastingCollector();
});
