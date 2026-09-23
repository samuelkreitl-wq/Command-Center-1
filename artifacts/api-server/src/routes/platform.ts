import { Router, type IRouter } from "express";
import { and, asc, desc, eq, like } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  appSettingsTable,
  changeLogTable,
  entitiesTable,
  fieldsTable,
  initializePlatformDatabase,
  platformDatabasePath,
  platformDb,
  recordValuesTable,
  recordsTable,
  relationshipsTable,
  systemsTable,
} from "../lib/platform-db";

const router: IRouter = Router();
initializePlatformDatabase();

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${randomUUID()}`;
const json = (value: unknown) => JSON.stringify(value ?? null);
const parseJson = <T>(value: string | null | undefined, fallback: T): T => {
  try {
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
};

function writeChange(systemId: string, action: string, payload: unknown) {
  platformDb.insert(changeLogTable).values({
    id: id("change"),
    systemId,
    action,
    payloadJson: json(payload),
    createdAt: now(),
  }).run();
}

function systemBundle(systemId: string) {
  const [system] = platformDb.select().from(systemsTable).where(eq(systemsTable.id, systemId)).all();
  if (!system) return null;
  const entities = platformDb.select().from(entitiesTable).where(eq(entitiesTable.systemId, systemId)).orderBy(asc(entitiesTable.name)).all();
  const entityIds = entities.map((entity) => entity.id);
  const fields = entityIds.length ? platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entityIds[0])).all() : [];
  const allFields = entityIds.flatMap((entityId) => platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entityId)).orderBy(asc(fieldsTable.position)).all());
  return {
    system: { ...system },
    entities: entities.map((entity) => ({
      ...entity,
      fields: allFields.filter((field) => field.entityId === entity.id).map((field) => ({
        ...field,
        config: parseJson(field.configJson, {}),
      })),
      records: platformDb.select().from(recordsTable).where(eq(recordsTable.entityId, entity.id)).all().map((record) => ({
        ...record,
        values: platformDb.select().from(recordValuesTable).where(eq(recordValuesTable.recordId, record.id)).all().reduce<Record<string, unknown>>((values, value) => {
          const [field] = allFields.filter((item) => item.id === value.fieldId);
          if (field) values[field.name] = parseJson(value.valueJson, null);
          return values;
        }, {}),
      })),
    })),
    relationships: platformDb.select().from(relationshipsTable).where(eq(relationshipsTable.systemId, systemId)).all(),
  };
}

router.get("/platform/health", (_req, res) => {
  res.json({ ready: true, storage: "sqlite", databasePath: platformDatabasePath });
});

router.get("/platform/systems", (_req, res, next) => {
  try {
    res.json(platformDb.select().from(systemsTable).where(eq(systemsTable.archived, false)).orderBy(desc(systemsTable.updatedAt)).all());
  } catch (error) {
    next(error);
  }
});

router.post("/platform/systems", (req, res, next) => {
  try {
    const timestamp = now();
    const system = {
      id: id("system"),
      name: String(req.body?.name ?? "").trim(),
      description: String(req.body?.description ?? "").trim(),
      archived: false,
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    if (!system.name) {
      res.status(400).json({ error: "System name is required" });
      return;
    }
    platformDb.insert(systemsTable).values(system).run();
    writeChange(system.id, "system.created", system);
    res.status(201).json(system);
  } catch (error) {
    next(error);
  }
});

router.get("/platform/systems/:systemId", (req, res, next) => {
  try {
    const bundle = systemBundle(req.params.systemId);
    if (!bundle) {
      res.status(404).json({ error: "System not found" });
      return;
    }
    res.json(bundle);
  } catch (error) {
    next(error);
  }
});

router.patch("/platform/systems/:systemId", (req, res, next) => {
  try {
    const timestamp = now();
    platformDb.update(systemsTable).set({
      ...(req.body?.name !== undefined ? { name: String(req.body.name).trim() } : {}),
      ...(req.body?.description !== undefined ? { description: String(req.body.description).trim() } : {}),
      ...(req.body?.archived !== undefined ? { archived: Boolean(req.body.archived) } : {}),
      updatedAt: timestamp,
    }).where(eq(systemsTable.id, req.params.systemId)).run();
    writeChange(req.params.systemId, "system.updated", req.body);
    const [system] = platformDb.select().from(systemsTable).where(eq(systemsTable.id, req.params.systemId)).all();
    res.json(system);
  } catch (error) {
    next(error);
  }
});

router.delete("/platform/systems/:systemId", (req, res, next) => {
  try {
    platformDb.update(systemsTable).set({ archived: true, updatedAt: now() }).where(eq(systemsTable.id, req.params.systemId)).run();
    writeChange(req.params.systemId, "system.archived", {});
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/platform/systems/:systemId/entities", (req, res, next) => {
  try {
    const entities = platformDb.select().from(entitiesTable).where(eq(entitiesTable.systemId, req.params.systemId)).orderBy(asc(entitiesTable.name)).all();
    res.json(entities.map((entity) => ({
      ...entity,
      fields: platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entity.id)).orderBy(asc(fieldsTable.position)).all().map((field) => ({ ...field, config: parseJson(field.configJson, {}) })),
    })));
  } catch (error) {
    next(error);
  }
});

router.post("/platform/systems/:systemId/entities", (req, res, next) => {
  try {
    const timestamp = now();
    const name = String(req.body?.name ?? "").trim();
    if (!name) {
      res.status(400).json({ error: "Entity name is required" });
      return;
    }
    const entity = {
      id: id("entity"),
      systemId: req.params.systemId,
      name,
      description: String(req.body?.description ?? "").trim(),
      singularLabel: String(req.body?.singularLabel ?? name).trim(),
      pluralLabel: String(req.body?.pluralLabel ?? `${name}s`).trim(),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    platformDb.insert(entitiesTable).values(entity).run();
    writeChange(entity.systemId, "entity.created", entity);
    res.status(201).json({ ...entity, fields: [] });
  } catch (error) {
    next(error);
  }
});

router.post("/platform/entities/:entityId/fields", (req, res, next) => {
  try {
    const [entity] = platformDb.select().from(entitiesTable).where(eq(entitiesTable.id, req.params.entityId)).all();
    if (!entity) {
      res.status(404).json({ error: "Entity not found" });
      return;
    }
    const name = String(req.body?.name ?? "").trim();
    const type = String(req.body?.type ?? "text");
    if (!name) {
      res.status(400).json({ error: "Field name is required" });
      return;
    }
    const position = platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entity.id)).all().length;
    const field = {
      id: id("field"),
      entityId: entity.id,
      name,
      type,
      required: Boolean(req.body?.required),
      defaultValue: req.body?.defaultValue === undefined ? null : json(req.body.defaultValue),
      position,
      configJson: json(req.body?.config ?? {}),
    };
    platformDb.insert(fieldsTable).values(field).run();
    writeChange(entity.systemId, "field.created", field);
    res.status(201).json({ ...field, config: parseJson(field.configJson, {}) });
  } catch (error) {
    next(error);
  }
});

router.get("/platform/entities/:entityId/records", (req, res, next) => {
  try {
    const [entity] = platformDb.select().from(entitiesTable).where(eq(entitiesTable.id, req.params.entityId)).all();
    if (!entity) {
      res.status(404).json({ error: "Entity not found" });
      return;
    }
    const fields = platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entity.id)).orderBy(asc(fieldsTable.position)).all();
    const query = String(req.query.q ?? "").trim().toLowerCase();
    const records = platformDb.select().from(recordsTable).where(eq(recordsTable.entityId, entity.id)).orderBy(desc(recordsTable.updatedAt)).all().map((record) => ({
      ...record,
      values: platformDb.select().from(recordValuesTable).where(eq(recordValuesTable.recordId, record.id)).all().reduce<Record<string, unknown>>((values, value) => {
        const field = fields.find((item) => item.id === value.fieldId);
        if (field) values[field.name] = parseJson(value.valueJson, null);
        return values;
      }, {}),
    }));
    res.json(query ? records.filter((record) => JSON.stringify(record.values).toLowerCase().includes(query)) : records);
  } catch (error) {
    next(error);
  }
});

router.post("/platform/entities/:entityId/records", (req, res, next) => {
  try {
    const [entity] = platformDb.select().from(entitiesTable).where(eq(entitiesTable.id, req.params.entityId)).all();
    if (!entity) {
      res.status(404).json({ error: "Entity not found" });
      return;
    }
    const fields = platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, entity.id)).all();
    const timestamp = now();
    const record = { id: id("record"), entityId: entity.id, createdAt: timestamp, updatedAt: timestamp };
    platformDb.transaction((transaction) => {
      transaction.insert(recordsTable).values(record).run();
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(req.body?.values ?? {}, field.name)) {
          transaction.insert(recordValuesTable).values({ id: id("value"), recordId: record.id, fieldId: field.id, valueJson: json(req.body.values[field.name]) }).run();
        }
      }
    });
    const response = { ...record, values: req.body?.values ?? {} };
    writeChange(entity.systemId, "record.created", response);
    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
});

router.patch("/platform/records/:recordId", (req, res, next) => {
  try {
    const [record] = platformDb.select().from(recordsTable).where(eq(recordsTable.id, req.params.recordId)).all();
    if (!record) {
      res.status(404).json({ error: "Record not found" });
      return;
    }
    const [entity] = platformDb.select().from(entitiesTable).where(eq(entitiesTable.id, record.entityId)).all();
    const fields = platformDb.select().from(fieldsTable).where(eq(fieldsTable.entityId, record.entityId)).all();
    platformDb.transaction((transaction) => {
      transaction.update(recordsTable).set({ updatedAt: now() }).where(eq(recordsTable.id, record.id)).run();
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(req.body?.values ?? {}, field.name)) {
          const existing = transaction.select().from(recordValuesTable).where(and(eq(recordValuesTable.recordId, record.id), eq(recordValuesTable.fieldId, field.id))).all()[0];
          if (existing) transaction.update(recordValuesTable).set({ valueJson: json(req.body.values[field.name]) }).where(eq(recordValuesTable.id, existing.id)).run();
          else transaction.insert(recordValuesTable).values({ id: id("value"), recordId: record.id, fieldId: field.id, valueJson: json(req.body.values[field.name]) }).run();
        }
      }
    });
    writeChange(entity?.systemId ?? "", "record.updated", { id: record.id, values: req.body?.values ?? {} });
    res.json({ ...record, updatedAt: now(), values: req.body?.values ?? {} });
  } catch (error) {
    next(error);
  }
});

router.delete("/platform/records/:recordId", (req, res, next) => {
  try {
    platformDb.delete(recordsTable).where(eq(recordsTable.id, req.params.recordId)).run();
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.post("/platform/systems/:systemId/relationships", (req, res, next) => {
  try {
    const relationship = {
      id: id("relationship"),
      systemId: req.params.systemId,
      fromEntityId: String(req.body?.fromEntityId ?? ""),
      toEntityId: String(req.body?.toEntityId ?? ""),
      name: String(req.body?.name ?? "Related records").trim(),
      cardinality: String(req.body?.cardinality ?? "one-to-many"),
      createdAt: now(),
    };
    if (!relationship.fromEntityId || !relationship.toEntityId) {
      res.status(400).json({ error: "Both related entities are required" });
      return;
    }
    platformDb.insert(relationshipsTable).values(relationship).run();
    writeChange(relationship.systemId, "relationship.created", relationship);
    res.status(201).json(relationship);
  } catch (error) {
    next(error);
  }
});

router.get("/platform/systems/:systemId/export", (req, res, next) => {
  try {
    const bundle = systemBundle(req.params.systemId);
    if (!bundle) {
      res.status(404).json({ error: "System not found" });
      return;
    }
    res.json({ format: "command-center-system", formatVersion: 1, exportedAt: now(), ...bundle });
  } catch (error) {
    next(error);
  }
});

router.post("/platform/settings", (req, res, next) => {
  try {
    const key = String(req.body?.key ?? "").trim();
    if (!key) {
      res.status(400).json({ error: "Setting key is required" });
      return;
    }
    platformDb.insert(appSettingsTable).values({ key, valueJson: json(req.body?.value), updatedAt: now() }).onConflictDoUpdate({
      target: appSettingsTable.key,
      set: { valueJson: json(req.body?.value), updatedAt: now() },
    }).run();
    res.status(201).json({ key, value: req.body?.value });
  } catch (error) {
    next(error);
  }
});

export default router;