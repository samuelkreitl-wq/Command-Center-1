import { Router, type IRouter } from "express";
import { getBitcoinForecastingSnapshot } from "../lib/bitcoin-forecasting";
import { getBitcoinEventMarkets } from "../lib/bitcoin-event-markets";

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

export default router;
