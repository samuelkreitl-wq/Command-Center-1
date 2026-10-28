import { Router, type IRouter } from "express";
import healthRouter from "./health";
import commandCenterRouter from "./command-center";
import consolidationRouter from "./consolidation";
import platformMemoryRouter from "./platform-memory";

const router: IRouter = Router();

router.use(healthRouter);
router.use(commandCenterRouter);
router.use(consolidationRouter);
router.use(platformMemoryRouter);

export default router;
