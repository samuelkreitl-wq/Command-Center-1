import { Router, type IRouter } from "express";
import healthRouter from "./health";
import commandCenterRouter from "./command-center";
import platformRouter from "./platform";

const router: IRouter = Router();

router.use(healthRouter);
router.use(commandCenterRouter);
router.use(platformRouter);

export default router;
