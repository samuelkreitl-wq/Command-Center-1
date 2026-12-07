import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

const databasePath =
  process.env["COMMAND_CENTER_DB_PATH"] ??
  path.join(process.cwd(), ".data", "command-center.sqlite");

mkdirSync(path.dirname(databasePath), { recursive: true });

export const platformSqlite = new Database(databasePath);
platformSqlite.pragma("journal_mode = WAL");
platformSqlite.pragma("foreign_keys = ON");

export const systemsTable = sqliteTable("systems", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  version: integer("version").notNull().default(1),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const entitiesTable = sqliteTable("entities", {
  id: text("id").primaryKey(),
  systemId: text("system_id").notNull().references(() => systemsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  singularLabel: text("singular_label").notNull(),
  pluralLabel: text("plural_label").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const fieldsTable = sqliteTable("fields", {
  id: text("id").primaryKey(),
  entityId: text("entity_id").notNull().references(() => entitiesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: text("type").notNull(),
  required: integer("required", { mode: "boolean" }).notNull().default(false),
  defaultValue: text("default_value"),
  position: integer("position").notNull().default(0),
  configJson: text("config_json").notNull().default("{}"),
});

export const relationshipsTable = sqliteTable("relationships", {
  id: text("id").primaryKey(),
  systemId: text("system_id").notNull().references(() => systemsTable.id, { onDelete: "cascade" }),
  fromEntityId: text("from_entity_id").notNull().references(() => entitiesTable.id, { onDelete: "cascade" }),
  toEntityId: text("to_entity_id").notNull().references(() => entitiesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  cardinality: text("cardinality").notNull().default("one-to-many"),
  createdAt: text("created_at").notNull(),
});

export const recordsTable = sqliteTable("records", {
  id: text("id").primaryKey(),
  entityId: text("entity_id").notNull().references(() => entitiesTable.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const recordValuesTable = sqliteTable("record_values", {
  id: text("id").primaryKey(),
  recordId: text("record_id").notNull().references(() => recordsTable.id, { onDelete: "cascade" }),
  fieldId: text("field_id").notNull().references(() => fieldsTable.id, { onDelete: "cascade" }),
  valueJson: text("value_json").notNull().default("null"),
});

export const viewsTable = sqliteTable("views", {
  id: text("id").primaryKey(),
  systemId: text("system_id").notNull().references(() => systemsTable.id, { onDelete: "cascade" }),
  entityId: text("entity_id").references(() => entitiesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  type: text("type").notNull(),
  configJson: text("config_json").notNull().default("{}"),
});

export const dashboardsTable = sqliteTable("dashboards", {
  id: text("id").primaryKey(),
  systemId: text("system_id").notNull().references(() => systemsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  configJson: text("config_json").notNull().default("{}"),
});

export const dashboardPanelsTable = sqliteTable("dashboard_panels", {
  id: text("id").primaryKey(),
  dashboardId: text("dashboard_id").notNull().references(() => dashboardsTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: text("kind").notNull(),
  position: integer("position").notNull().default(0),
  configJson: text("config_json").notNull().default("{}"),
});

export const changeLogTable = sqliteTable("change_log", {
  id: text("id").primaryKey(),
  systemId: text("system_id").references(() => systemsTable.id, { onDelete: "cascade" }),
  action: text("action").notNull(),
  payloadJson: text("payload_json").notNull().default("{}"),
  createdAt: text("created_at").notNull(),
});

export const appSettingsTable = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  valueJson: text("value_json").notNull().default("null"),
  updatedAt: text("updated_at").notNull(),
});

export const platformSchema = {
  systemsTable,
  entitiesTable,
  fieldsTable,
  relationshipsTable,
  recordsTable,
  recordValuesTable,
  viewsTable,
  dashboardsTable,
  dashboardPanelsTable,
  changeLogTable,
  appSettingsTable,
};

export const platformDb = drizzle(platformSqlite, { schema: platformSchema });

let initialized = false;

export function initializePlatformDatabase() {
  if (initialized) return;
  platformSqlite.exec(`
    CREATE TABLE IF NOT EXISTS systems (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      archived INTEGER NOT NULL DEFAULT 0,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      system_id TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      singular_label TEXT NOT NULL,
      plural_label TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS fields (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      required INTEGER NOT NULL DEFAULT 0,
      default_value TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS relationships (
      id TEXT PRIMARY KEY,
      system_id TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
      from_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      to_entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      cardinality TEXT NOT NULL DEFAULT 'one-to-many',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS records (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS record_values (
      id TEXT PRIMARY KEY,
      record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
      field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE,
      value_json TEXT NOT NULL DEFAULT 'null'
    );
    CREATE TABLE IF NOT EXISTS views (
      id TEXT PRIMARY KEY,
      system_id TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
      entity_id TEXT REFERENCES entities(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS dashboards (
      id TEXT PRIMARY KEY,
      system_id TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      config_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS dashboard_panels (
      id TEXT PRIMARY KEY,
      dashboard_id TEXT NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE IF NOT EXISTS change_log (
      id TEXT PRIMARY KEY,
      system_id TEXT REFERENCES systems(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL DEFAULT 'null',
      updated_at TEXT NOT NULL
    );
  `);
  initialized = true;
}

export const platformDatabasePath = databasePath;