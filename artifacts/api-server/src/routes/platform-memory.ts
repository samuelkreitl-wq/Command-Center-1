import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import {
  activityEventsTable,
  db,
  platformMemoriesTable,
} from "@workspace/db";
import {
  CreateMemoryRecordBody,
  CreateMemoryRecordResponse,
  ListActivityEventsResponse,
  ListMemoryRecordsResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

router.use(requireAuth);

router.get("/memory/records", async (req, res): Promise<void> => {
  const records = await db
    .select()
    .from(platformMemoriesTable)
    .where(eq(platformMemoriesTable.userId, req.userId!))
    .orderBy(desc(platformMemoriesTable.createdAt))
    .limit(100);
  res.json(
    ListMemoryRecordsResponse.parse(
      records.map((record) => ({
        id: record.id,
        subject: record.subject,
        content: record.content,
        domain: record.domain,
        sourceReference: record.sourceReference,
        createdAt: record.createdAt.toISOString(),
      })),
    ),
  );
});

router.post("/memory/records", async (req, res): Promise<void> => {
  const parsed = CreateMemoryRecordBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const record = await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(platformMemoriesTable)
      .values({
        userId: req.userId!,
        subject: parsed.data.subject,
        content: parsed.data.content,
        domain: parsed.data.domain ?? "general",
        sourceReference: parsed.data.sourceReference ?? null,
      })
      .returning();
    await tx.insert(activityEventsTable).values({
      userId: req.userId!,
      eventType: "memory.captured",
      entityType: "memory",
      entityId: String(saved.id),
      summary: `Captured memory: ${saved.subject}`,
      details: {
        domain: saved.domain,
        sourceReference: saved.sourceReference,
      },
    });
    return saved;
  });

  res.status(201).json(
    CreateMemoryRecordResponse.parse({
      id: record.id,
      subject: record.subject,
      content: record.content,
      domain: record.domain,
      sourceReference: record.sourceReference,
      createdAt: record.createdAt.toISOString(),
    }),
  );
});

router.get("/activity/events", async (req, res): Promise<void> => {
  const events = await db
    .select()
    .from(activityEventsTable)
    .where(eq(activityEventsTable.userId, req.userId!))
    .orderBy(desc(activityEventsTable.createdAt))
    .limit(100);
  const response = events.map((event) => ({
    id: event.id,
    eventType: event.eventType,
    entityType: event.entityType,
    entityId: event.entityId,
    summary: event.summary,
    details: event.details,
    createdAt: event.createdAt.toISOString(),
  }));
  res.json(ListActivityEventsResponse.parse(response));
});

export default router;
