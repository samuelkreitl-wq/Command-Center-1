import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
export {
  btc15LedgerEventsTable,
  btc15MarketSettlementsTable,
  btc15TradesTable,
  type Btc15LedgerEvent,
  type Btc15MarketSettlement,
  type Btc15Trade,
} from "./btc15";

export const workspaceItemsTable = pgTable("workspace_items", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  module: text("module").notNull(),
  title: text("title").notNull(),
  detail: text("detail"),
  status: text("status").notNull().default("active"),
  value: numeric("value", { precision: 12, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assistantMessagesTable = pgTable("assistant_messages", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  content: text("content").notNull(),
  response: text("response").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const consolidationSourcesTable = pgTable(
  "consolidation_sources",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    sourceType: text("source_type").notNull(),
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    url: text("url"),
    defaultBranch: text("default_branch"),
    isPrivate: boolean("is_private").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    auditStatus: text("audit_status").notNull().default("discovered"),
    targetArea: text("target_area"),
    auditNotes: text("audit_notes"),
    sourceMetadata: jsonb("source_metadata").$type<Record<string, unknown>>(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => ({
    sourceIdentity: uniqueIndex("consolidation_sources_identity").on(
      table.userId,
      table.sourceType,
      table.externalId,
    ),
  }),
);

export const platformMemoriesTable = pgTable("platform_memories", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  subject: text("subject").notNull(),
  content: text("content").notNull(),
  domain: text("domain").notNull().default("general"),
  sourceReference: text("source_reference"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const activityEventsTable = pgTable("activity_events", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  eventType: text("event_type").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id"),
  summary: text("summary").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertWorkspaceItemSchema = createInsertSchema(workspaceItemsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type WorkspaceItem = typeof workspaceItemsTable.$inferSelect;
export type InsertWorkspaceItem = typeof workspaceItemsTable.$inferInsert;
export type AssistantMessage = typeof assistantMessagesTable.$inferSelect;
export type ConsolidationSource =
  typeof consolidationSourcesTable.$inferSelect;
export type PlatformMemory = typeof platformMemoriesTable.$inferSelect;
export type ActivityEvent = typeof activityEventsTable.$inferSelect;