import { Router, type IRouter } from "express";
import { getBitcoinForecastingSnapshot } from "../lib/bitcoin-forecasting";
import { getBitcoinEventMarkets } from "../lib/bitcoin-event-markets";
import { getExternalForecastSnapshot } from "../lib/external-forecasts";
import { GetBitcoinExternalForecastsResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/forecasting/bitcoin", async (req, res): Promise<void> => {
  const snapshot = await getBitcoinForecastingSnapshot();
  if (snapshot.error && snapshot.currentPrice === null) {
    req.log.warn({ error: snapshot.error }, "Bitcoin research feed unavailable");
  }
  res.json(snapshot);
});

router.get("/forecasting/bitcoin/events", async (_req, res): Promise<void> => {
  res.json(await getBitcoinEventMarkets());
});

router.get("/forecasting/bitcoin/external", async (_req, res): Promise<void> => {
  res.json(GetBitcoinExternalForecastsResponse.parse(await getExternalForecastSnapshot()));
});

export default router;
