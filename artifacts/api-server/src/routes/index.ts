import { Router, type IRouter } from "express";
import healthRouter from "./health";
import commandCenterRouter from "./command-center";
import platformRouter from "./platform";
import tradingRouter from "./trading";
import bitcoinForecastingRouter from "./bitcoin-forecasting";
import bitcoinPaperRouter from "./bitcoin-paper";

const router: IRouter = Router();

router.use(healthRouter);
router.use(commandCenterRouter);
router.use(platformRouter);
router.use(tradingRouter);
router.use(bitcoinForecastingRouter);
router.use(bitcoinPaperRouter);

export default router;
