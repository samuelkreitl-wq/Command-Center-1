import { Router, type IRouter } from "express";
import healthRouter from "./health";
import commandCenterRouter from "./command-center";

const router: IRouter = Router();

router.use(healthRouter);
router.use(commandCenterRouter);

export default router;
