import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  CreateProjectBody,
  GetProjectParams,
  ListActivityQueryParams,
  ListResourcesQueryParams,
} from "@workspace/api-zod";
import { projectsTable } from "@workspace/db/schema";
import { randomUUID } from "node:crypto";

const router: IRouter = Router();

// These collections have no persisted source or authorized provider yet.
// Returning empty collections is intentional: callers must not treat a planned
// integration or a product concept as a connected resource or activity record.
router.get("/command-center/overview", async (_req, res, next) => {
  try {
    const projects = await db.select({ id: projectsTable.id }).from(projectsTable);
    res.json({
      projectCount: projects.length,
      capabilityCount: 0,
      resourceCount: 0,
      connectedCount: 0,
      activeSignal: projects.length
        ? "Project registry entries are available; capabilities, resources, and integrations are not connected."
        : "No project records are available yet.",
      layers: [],
    });
  } catch (error) {
    next(error);
  }
});

router.get("/command-center/modules", (_req, res) => res.json([]));

router.get("/projects", async (_req, res, next) => {
  try {
    const rows = await db.select().from(projectsTable).orderBy(asc(projectsTable.name));
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

router.post("/projects", async (req, res, next) => {
  try {
    const input = CreateProjectBody.parse(req.body);
    const project = {
      id: `project-${randomUUID()}`,
      ...input,
      status: "registered",
      capabilities: [],
      updatedAt: new Date(),
    };
    await db.insert(projectsTable).values(project);
    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
});

router.get("/projects/:projectId", async (req, res, next) => {
  try {
    const { projectId } = GetProjectParams.parse(req.params);
    const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, projectId));
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(project);
  } catch (error) {
    next(error);
  }
});

router.get("/capabilities", (_req, res) => res.json([]));

router.get("/resources", (req, res, next) => {
  try {
    ListResourcesQueryParams.parse(req.query);
    res.json([]);
  } catch (error) {
    next(error);
  }
});

router.get("/activity", (req, res, next) => {
  try {
    ListActivityQueryParams.parse(req.query);
    res.json([]);
  } catch (error) {
    next(error);
  }
});

router.get("/integrations", (_req, res) => res.json([]));

router.post("/integrations/:integrationId/connect", (_req, res) => {
  res.status(409).json({ error: "No integration is configured for this app yet." });
});

export default router;
