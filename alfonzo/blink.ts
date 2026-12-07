/**
 * Blink client configuration.
 * AlfonzoCore read VITE_BLINK_PROJECT_ID and VITE_BLINK_PUBLISHABLE_KEY,
 * and also fell back to literals. This module reads those env names only.
 * It never embeds a key. Callers must not log or return the values.
 */

export const BLINK_PROJECT_ID_ENV = "VITE_BLINK_PROJECT_ID";
export const BLINK_PUBLISHABLE_KEY_ENV = "VITE_BLINK_PUBLISHABLE_KEY";

export type BlinkConfig = {
  projectId: string;
  publishableKey: string;
  configured: boolean;
};

export function readBlinkEnv(env: Record<string, string | undefined> = process.env): BlinkConfig {
  const projectId = (env[BLINK_PROJECT_ID_ENV] ?? "").trim();
  const publishableKey = (env[BLINK_PUBLISHABLE_KEY_ENV] ?? "").trim();
  return {
    projectId,
    publishableKey,
    configured: projectId.length > 0 && publishableKey.length > 0,
  };
}

/** Safe to send to the browser. Names and a boolean. Never the values. */
export function blinkStatus(env: Record<string, string | undefined> = process.env) {
  const config = readBlinkEnv(env);
  return {
    configured: config.configured,
    projectIdEnv: BLINK_PROJECT_ID_ENV,
    publishableKeyEnv: BLINK_PUBLISHABLE_KEY_ENV,
    authRequired: false,
    authMode: "managed" as const,
  };
}

export type BlinkOpenResult = { ok: true } | { ok: false; reason: string };

/**
 * Builds the same Blink client AlfonzoCore built, from the central env.
 * The SDK is loaded only when both values are present.
 */
export async function openBlinkClient(env: Record<string, string | undefined> = process.env): Promise<BlinkOpenResult> {
  const config = readBlinkEnv(env);
  if (!config.configured) {
    return { ok: false, reason: `Set ${BLINK_PROJECT_ID_ENV} and ${BLINK_PUBLISHABLE_KEY_ENV} in the central env. No key is stored in the repo.` };
  }
  try {
    const { createClient } = await import("@blinkdotnew/sdk");
    createClient({
      projectId: config.projectId,
      publishableKey: config.publishableKey,
      authRequired: false,
      auth: { mode: "managed" },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: "Blink client failed to start" };
  }
}
