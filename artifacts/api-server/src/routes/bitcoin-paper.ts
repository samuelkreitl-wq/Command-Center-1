import { Router, type IRouter } from "express";
import { controlBitcoinPaperEngine, getBitcoinPaperSnapshot } from "../lib/bitcoin-paper-engine";

const router: IRouter = Router();

router.get("/forecasting/bitcoin/paper", (_req, res): void => {
  res.json(getBitcoinPaperSnapshot());
});

router.post("/forecasting/bitcoin/paper/control", (req, res): void => {
  const { action, confirmation } = req.body ?? {};
  try {
    res.json(controlBitcoinPaperEngine(action, confirmation));
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Paper control request was invalid" });
  }
});

export default router;
