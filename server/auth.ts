import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

export type AuthDecision = { ok: true; actor: string } | { ok: false };

function presentedToken(req: IncomingMessage): string {
  const header = req.headers.authorization;
  if (typeof header === "string" && /^bearer\s+/i.test(header)) return header.replace(/^bearer\s+/i, "").trim();
  const cookie = req.headers.cookie;
  if (typeof cookie === "string") {
    const match = cookie.match(/(?:^|;\s*)__session=([^;]+)/);
    if (match) return decodeURIComponent(match[1]);
  }
  return "";
}

function sameSecret(presented: string, expected: string): boolean {
  if (!presented || !expected) return false;
  const left = createHash("sha256").update(presented, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

async function clerkOwner(token: string, env: Record<string, string | undefined>): Promise<string | null> {
  const secret = env.CLERK_SECRET_KEY?.trim();
  const owner = env.CLERK_OWNER_USER_ID?.trim();
  if (!secret || !owner || !token) return null;
  try {
    const mod = await import("@clerk/backend") as {
      verifyToken?: (token: string, options: { secretKey: string }) => Promise<{ sub?: string }>;
    };
    if (typeof mod.verifyToken !== "function") return null;
    const claims = await mod.verifyToken(token, { secretKey: secret });
    return claims.sub === owner ? owner : null;
  } catch {
    return null;
  }
}

/** Bearer DESK_API_TOKEN, or a Clerk session whose user is CLERK_OWNER_USER_ID. */
export async function authorize(req: IncomingMessage, env: Record<string, string | undefined>): Promise<AuthDecision> {
  const token = presentedToken(req);
  const desk = env.DESK_API_TOKEN?.trim() || "";
  if (desk && sameSecret(token, desk)) return { ok: true, actor: "bearer" };
  const owner = await clerkOwner(token, env);
  if (owner) return { ok: true, actor: `clerk:${owner}` };
  return { ok: false };
}
