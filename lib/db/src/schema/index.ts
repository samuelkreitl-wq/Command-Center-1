import {
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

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

export const insertWorkspaceItemSchema = createInsertSchema(workspaceItemsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type WorkspaceItem = typeof workspaceItemsTable.$inferSelect;
export type InsertWorkspaceItem = typeof workspaceItemsTable.$inferInsert;
export type AssistantMessage = typeof assistantMessagesTable.$inferSelect;