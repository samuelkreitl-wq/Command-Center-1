import { Router, type IRouter } from "express";
import { getBitcoinForecastingSnapshot } from "../lib/bitcoin-forecasting";

const router: IRouter = Router();

router.get("/forecasting/bitcoin", async (req, res): Promise<void> => {
  const snapshot = await getBitcoinForecastingSnapshot();
  if (snapshot.error && snapshot.currentPrice === null) {
    req.log.warn({ error: snapshot.error }, "Bitcoin research feed unavailable");
  }
  res.json(snapshot);
});

export default router;
