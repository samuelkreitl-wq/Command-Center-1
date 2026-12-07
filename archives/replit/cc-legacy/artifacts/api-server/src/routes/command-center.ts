import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import {
  activityEventsTable,
  db,
  workspaceItemsTable,
  assistantMessagesTable,
} from "@workspace/db";
import {
  CreateAssistantMessageBody,
  CreateAssistantMessageResponse,
  CreateItemBody,
  CreateItemResponse,
  DeleteItemParams,
  GetDashboardSummaryResponse,
  ListItemsQueryParams,
  ListItemsResponse,
  UpdateItemBody,
  UpdateItemParams,
  UpdateItemResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();
const modules = [
  "command-center",
  "ai-operator",
  "projects",
  "research",
  "money",
  "btc15",
  "sports",
  "decision-ledger",
  "files",
  "browser",
  "terminal",
  "ai-assistant",
] as const;

function publicItem(item: typeof workspaceItemsTable.$inferSelect) {
  return {
    id: item.id,
    module: item.module,
    title: item.title,
    detail: item.detail,
    status: item.status,
    value: item.value == null ? null : Number(item.value),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

function parseItemId(req: Parameters<Parameters<typeof router.get>[1]>[0]) {
  return Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id);
}

async function ensureStarterItems(userId: string): Promise<void> {
  const existing = await db
    .select({ id: workspaceItemsTable.id })
    .from(workspaceItemsTable)
    .where(eq(workspaceItemsTable.userId, userId))
    .limit(1);
  if (existing.length > 0) return;

  await db.insert(workspaceItemsTable).values([
    {
      userId,
      module: "projects",
      title: "Consolidate workspace",
      detail: "Bring every useful project surface into one operating view.",
      status: "active",
    },
    {
      userId,
      module: "research",
      title: "Review open threads",
      detail: "Capture the next research question and its source.",
      status: "queued",
    },
    {
      userId,
      module: "money",
      title: "Monthly runway",
      detail: "Track the number that keeps decisions grounded.",
      status: "active",
      value: "3.00",
    },
  ]);
}

router.use(requireAuth);

router.get("/dashboard/summary", async (req, res): Promise<void> => {
  await ensureStarterItems(req.userId!);
  const items = await db
    .select()
    .from(workspaceItemsTable)
    .where(eq(workspaceItemsTable.userId, req.userId!))
    .orderBy(desc(workspaceItemsTable.updatedAt));
  const recentItems = items.slice(0, 6).map(publicItem);
  const moduleCounts = modules.map((module) => ({
    module,
    count: items.filter((item) => item.module === module).length,
  }));
  const response = {
    activeCount: items.filter((item) => item.status === "active").length,
    queuedCount: items.filter((item) => item.status === "queued").length,
    completedCount: items.filter((item) => item.status === "done").length,
    moneyValue: items
      .filter((item) => item.module === "money")
      .reduce((total, item) => total + Number(item.value ?? 0), 0),
    recentItems,
    moduleCounts,
  };
  res.json(GetDashboardSummaryResponse.parse(response));
});

router.get("/items", async (req, res): Promise<void> => {
  const parsed = ListItemsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const conditions = [eq(workspaceItemsTable.userId, req.userId!)];
  if (parsed.data.module) {
    conditions.push(eq(workspaceItemsTable.module, parsed.data.module));
  }
  const items = await db
    .select()
    .from(workspaceItemsTable)
    .where(and(...conditions))
    .orderBy(desc(workspaceItemsTable.updatedAt));
  res.json(ListItemsResponse.parse(items.map(publicItem)));
});

router.post("/items", async (req, res): Promise<void> => {
  const parsed = CreateItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [item] = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workspaceItemsTable)
      .values({
        ...parsed.data,
        userId: req.userId!,
        value: parsed.data.value == null ? null : String(parsed.data.value),
      })
      .returning();
    await tx.insert(activityEventsTable).values({
      userId: req.userId!,
      eventType: "workspace-item.created",
      entityType: "workspace-item",
      entityId: String(created.id),
      summary: `Created ${created.module} item: ${created.title}`,
      details: { module: created.module, status: created.status },
    });
    return [created];
  });
  res.status(201).json(CreateItemResponse.parse(publicItem(item)));
});

router.patch("/items/:id", async (req, res): Promise<void> => {
  const params = UpdateItemParams.safeParse({ id: parseItemId(req) });
  const parsed = UpdateItemBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid item update" });
    return;
  }
  const updateData = {
    ...parsed.data,
    value: parsed.data.value == null ? undefined : String(parsed.data.value),
    updatedAt: new Date(),
  };
  const [item] = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(workspaceItemsTable)
      .set(updateData)
      .where(
        and(
          eq(workspaceItemsTable.id, params.data.id),
          eq(workspaceItemsTable.userId, req.userId!),
        ),
      )
      .returning();
    if (updated) {
      await tx.insert(activityEventsTable).values({
        userId: req.userId!,
        eventType: "workspace-item.updated",
        entityType: "workspace-item",
        entityId: String(updated.id),
        summary: `Updated ${updated.module} item: ${updated.title}`,
        details: { module: updated.module, status: updated.status },
      });
    }
    return [updated];
  });
  if (!item) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  res.json(UpdateItemResponse.parse(publicItem(item)));
});

router.delete("/items/:id", async (req, res): Promise<void> => {
  const params = DeleteItemParams.safeParse({ id: parseItemId(req) });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const deleted = await db.transaction(async (tx) => {
    const rows = await tx
      .delete(workspaceItemsTable)
      .where(
        and(
          eq(workspaceItemsTable.id, params.data.id),
          eq(workspaceItemsTable.userId, req.userId!),
        ),
      )
      .returning({ id: workspaceItemsTable.id });
    if (rows[0]) {
      await tx.insert(activityEventsTable).values({
        userId: req.userId!,
        eventType: "workspace-item.deleted",
        entityType: "workspace-item",
        entityId: String(rows[0].id),
        summary: `Deleted workspace item ${rows[0].id}`,
      });
    }
    return rows;
  });
  if (deleted.length === 0) {
    res.status(404).json({ error: "Item not found" });
    return;
  }
  res.sendStatus(204);
});

router.post("/assistant/messages", async (req, res): Promise<void> => {
  const parsed = CreateAssistantMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const response =
    "Captured in your Command Center. Connect an AI provider to turn this into an executed task.";
  const [message] = await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(assistantMessagesTable)
      .values({ userId: req.userId!, content: parsed.data.content, response })
      .returning();
    await tx.insert(activityEventsTable).values({
      userId: req.userId!,
      eventType: "assistant.message-captured",
      entityType: "assistant-message",
      entityId: String(saved.id),
      summary: "Captured assistant message",
    });
    return [saved];
  });
  res.status(201).json(
    CreateAssistantMessageResponse.parse({
      id: message.id,
      content: message.content,
      response: message.response,
      createdAt: message.createdAt.toISOString(),
    }),
  );
});

export default router;