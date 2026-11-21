import { Router, type IRouter } from "express";
import healthRouter from "./health";
import commandCenterRouter from "./command-center";
import consolidationRouter from "./consolidation";
import platformMemoryRouter from "./platform-memory";
import btc15Router from "./btc15";

const router: IRouter = Router();

router.use(healthRouter);
router.use(commandCenterRouter);
router.use(consolidationRouter);
router.use(platformMemoryRouter);
router.use(btc15Router);

export default router;
