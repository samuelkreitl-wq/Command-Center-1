import { createInsertSchema } from "drizzle-zod";
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const projectsTable = pgTable("command_center_projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  summary: text("summary").notNull(),
  source: text("source").notNull(),
  capabilities: text("capabilities").array().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

export const insertProjectSchema = createInsertSchema(projectsTable).omit({
  updatedAt: true,
});

export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projectsTable.$inferSelect;