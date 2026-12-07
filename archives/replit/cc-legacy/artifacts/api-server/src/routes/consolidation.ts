import { existsSync, readFileSync, readdirSync, type Dirent } from "node:fs";
import path from "node:path";
import { Router, type IRouter } from "express";
import { and, asc, eq } from "drizzle-orm";
import { ReplitConnectors } from "@replit/connectors-sdk";
import {
  activityEventsTable,
  db,
  consolidationSourcesTable,
  type ConsolidationSource,
} from "@workspace/db";
import {
  DiscoverGitHubSourcesResponse,
  DiscoverWorkspaceSourcesResponse,
  ListConsolidationSourcesResponse,
  UpdateConsolidationSourceBody,
  UpdateConsolidationSourceParams,
  UpdateConsolidationSourceResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/requireAuth";

const router: IRouter = Router();

type GitHubRepository = {
  id: number;
  full_name: string;
  name: string;
  description: string | null;
  html_url: string;
  default_branch: string | null;
  private: boolean;
  archived: boolean;
  fork: boolean;
  language: string | null;
  pushed_at: string | null;
  updated_at: string | null;
};

function findWorkspaceRoot(start = process.cwd()): string {
  let current = path.resolve(start);
  while (true) {
    if (existsSync(path.join(current, "pnpm-workspace.yaml"))) return current;
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error("Workspace root was not found.");
    }
    current = parent;
  }
}

function safeProjectManifest(filePath: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(filePath, "utf8")) as Record<
      string,
      unknown
    >;
  } catch {
    return null;
  }
}

function localProjectCandidates(root: string) {
  const candidates: {
    externalId: string;
    name: string;
    description: string | null;
    sourceMetadata: Record<string, unknown>;
  }[] = [];

  const excludedDirectories = new Set([
    ".agents", ".git", ".local", ".next", ".output", ".replit", ".turbo",
    ".vite", "attached_assets", "build", "coverage", "dist",
    "generated-artifacts", "node_modules", "out", "target", "vendor",
  ]);

  const visit = (directory: string, relativeDirectory: string) => {
    let entries: Dirent[];
    try {
      entries = readdirSync(directory, { withFileTypes: true });
    } catch {
      return;
    }

    if (relativeDirectory) {
      const manifestEntry = entries.find(
        (entry) => entry.isFile() && entry.name === "package.json",
      );
      if (manifestEntry) {
        const relativePath = relativeDirectory.split(path.sep).join("/");
        const manifest = safeProjectManifest(
          path.join(directory, manifestEntry.name),
        );
        if (manifest) {
          candidates.push({
            externalId: `workspace:${relativePath}`,
            name:
              typeof manifest.name === "string"
                ? manifest.name
                : path.basename(directory),
            description:
              typeof manifest.description === "string"
                ? manifest.description
                : null,
            sourceMetadata: {
              relativePath,
              packageName:
                typeof manifest.name === "string" ? manifest.name : null,
              packageVersion:
                typeof manifest.version === "string" ? manifest.version : null,
              inventoryKind:
                relativePath.split("/")[0] === "artifacts"
                  ? "artifact"
                  : "workspace-package",
            },
          });
        }
      }
    }

    for (const entry of entries) {
      if (
        !entry.isDirectory() ||
        entry.name.startsWith(".") ||
        excludedDirectories.has(entry.name)
      ) {
        continue;
      }
      visit(
        path.join(directory, entry.name),
        relativeDirectory
          ? path.join(relativeDirectory, entry.name)
          : entry.name,
      );
    }
  };
  visit(root, "");

  return candidates;
}

async function upsertSources(
  userId: string,
  sourceType: "workspace" | "github",
  rows: (typeof consolidationSourcesTable.$inferInsert)[],
): Promise<ConsolidationSource[]> {
  return db.transaction(async (tx) => {
    for (const row of rows) {
      await tx
        .insert(consolidationSourcesTable)
        .values(row)
        .onConflictDoUpdate({
          target: [
            consolidationSourcesTable.userId,
            consolidationSourcesTable.sourceType,
            consolidationSourcesTable.externalId,
          ],
          set: {
            name: row.name,
            description: row.description,
            url: row.url,
            defaultBranch: row.defaultBranch,
            isPrivate: row.isPrivate,
            isArchived: row.isArchived,
            sourceMetadata: row.sourceMetadata,
            lastSeenAt: new Date(),
            updatedAt: new Date(),
          },
        });
    }
    await tx.insert(activityEventsTable).values({
      userId,
      eventType: "source-inventory.refreshed",
      entityType: "source-inventory",
      summary: `Refreshed ${sourceType} source inventory`,
      details: { discoveredCount: rows.length, sourceType },
    });
    return tx
      .select()
      .from(consolidationSourcesTable)
      .where(
        and(
          eq(consolidationSourcesTable.userId, userId),
          eq(consolidationSourcesTable.sourceType, sourceType),
        ),
      )
      .orderBy(
        asc(consolidationSourcesTable.sourceType),
        asc(consolidationSourcesTable.name),
      );
  });
}

function publicSource(source: ConsolidationSource) {
  return {
    id: source.id,
    sourceType: source.sourceType,
    externalId: source.externalId,
    name: source.name,
    description: source.description,
    url: source.url,
    defaultBranch: source.defaultBranch,
    isPrivate: source.isPrivate,
    isArchived: source.isArchived,
    auditStatus: source.auditStatus,
    targetArea: source.targetArea,
    auditNotes: source.auditNotes,
    lastSeenAt: source.lastSeenAt.toISOString(),
    createdAt: source.createdAt.toISOString(),
    updatedAt: source.updatedAt.toISOString(),
  };
}

router.use(requireAuth);

router.get("/consolidation/sources", async (req, res): Promise<void> => {
  const sources = await db
    .select()
    .from(consolidationSourcesTable)
    .where(eq(consolidationSourcesTable.userId, req.userId!))
    .orderBy(
      asc(consolidationSourcesTable.sourceType),
      asc(consolidationSourcesTable.name),
    );
  res.json(ListConsolidationSourcesResponse.parse(sources.map(publicSource)));
});

router.post(
  "/consolidation/discover/workspace",
  async (req, res): Promise<void> => {
    const root = findWorkspaceRoot();
    const candidates = localProjectCandidates(root);
    const sources = await upsertSources(
      req.userId!,
      "workspace",
      candidates.map((candidate) => ({
        userId: req.userId!,
        sourceType: "workspace",
        externalId: candidate.externalId,
        name: candidate.name,
        description: candidate.description,
        sourceMetadata: candidate.sourceMetadata,
      })),
    );
    res.json(
      DiscoverWorkspaceSourcesResponse.parse(sources.map(publicSource)),
    );
  },
);

router.post(
  "/consolidation/discover/github",
  async (req, res): Promise<void> => {
    try {
      const connectors = new ReplitConnectors();
      const repositories: GitHubRepository[] = [];
      let nextPath: string | null =
        "/user/repos?sort=pushed&per_page=100&visibility=all&page=1";
      let pageCount = 0;

      while (nextPath && pageCount < 50) {
        const response = await connectors.proxy("github", nextPath, {
          method: "GET",
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!response.ok) {
          req.log.warn(
            { statusCode: response.status },
            "GitHub inventory request was not successful",
          );
          res
            .status(424)
            .json({ error: "GitHub could not be reached through its connection." });
          return;
        }

        const page = (await response.json()) as GitHubRepository[];
        repositories.push(...page);
        const linkHeader = response.headers.get("link") ?? "";
        const nextUrl = linkHeader
          .split(",")
          .find((link) => link.includes('rel="next"'))
          ?.match(/<([^>]+)>/)?.[1];
        nextPath = nextUrl
          ? `${new URL(nextUrl).pathname}${new URL(nextUrl).search}`
          : null;
        pageCount += 1;
      }

      const rows = repositories.map((repo) => ({
        userId: req.userId!,
        sourceType: "github",
        externalId: `github:${repo.id}`,
        name: repo.full_name || repo.name,
        description: repo.description,
        url: repo.html_url,
        defaultBranch: repo.default_branch,
        isPrivate: Boolean(repo.private),
        isArchived: Boolean(repo.archived),
        sourceMetadata: {
          fork: Boolean(repo.fork),
          language: repo.language,
          pushedAt: repo.pushed_at,
          providerUpdatedAt: repo.updated_at,
        },
      }));
      const sources = await upsertSources(req.userId!, "github", rows);
      res.json(DiscoverGitHubSourcesResponse.parse(sources.map(publicSource)));
    } catch (error) {
      req.log.warn(
        {
          errorType:
            error instanceof Error ? error.name : "UnknownConnectorError",
        },
        "GitHub inventory discovery failed",
      );
      res
        .status(424)
        .json({ error: "GitHub could not be reached through its connection." });
    }
  },
);

router.patch(
  "/consolidation/sources/:id",
  async (req, res): Promise<void> => {
    const params = UpdateConsolidationSourceParams.safeParse({
      id: Number(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id),
    });
    const parsed = UpdateConsolidationSourceBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Invalid source review update." });
      return;
    }
    if (Object.keys(parsed.data).length === 0) {
      res.status(400).json({ error: "At least one review field is required." });
      return;
    }

    const [source] = await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(consolidationSourcesTable)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(
          and(
            eq(consolidationSourcesTable.id, params.data.id),
            eq(consolidationSourcesTable.userId, req.userId!),
          ),
        )
        .returning();
      if (updated) {
        await tx.insert(activityEventsTable).values({
          userId: req.userId!,
          eventType: "source-review.updated",
          entityType: "consolidation-source",
          entityId: String(updated.id),
          summary: `Updated review for ${updated.name}`,
          details: {
            auditStatus: updated.auditStatus,
            targetArea: updated.targetArea,
          },
        });
      }
      return [updated];
    });

    if (!source) {
      res.status(404).json({ error: "Source not found." });
      return;
    }
    res.json(UpdateConsolidationSourceResponse.parse(publicSource(source)));
  },
);

export default router;
