/**
 * ACE — the single shared decision framework for Sophia Command Center.
 *
 * ACE turns a proposed action plus its evidence into one of four outcomes:
 *   act         — evidence is sufficient and required authorization is already granted
 *   wait        — something must happen first (authorization, a blocker, missing user input)
 *   investigate — evidence is missing, stale, simulated, or contradictory
 *   decline     — the action is unsupported or outside what this app is permitted to do
 *
 * ACE never executes anything and never grants authorization. "act" only means the
 * caller may proceed through its own existing gate (for example, the Place bet
 * password check). Financial and external actions can never become "act" inside ACE
 * without an explicit, already-granted authorization supplied by that existing gate.
 */

export type AceOutcome = "act" | "wait" | "investigate" | "decline";
export type AceDomain = "internal" | "creative" | "external" | "financial" | "unsupported";
export type AceEvidenceKind = "observed" | "user-entered" | "estimated" | "simulated";

export type AceEvidence = {
  claim: string;
  source: string;
  observedAt?: string;
  kind: AceEvidenceKind;
  /** true if this evidence supports the action, false if it argues against it. */
  supports: boolean;
};

export type AceAuthorization = {
  /** Whether the existing app gate requires an explicit decision before this action. */
  required: boolean;
  /** Set only by the existing gate (user confirmation, approval password). ACE never sets it. */
  granted: boolean;
  /** Human-readable name of the gate, e.g. "your confirmation" or "Place bet approval password". */
  gate: string;
};

export type AceInput = {
  action: string;
  domain: AceDomain;
  evidence: readonly AceEvidence[];
  authorization: AceAuthorization;
  blockers?: readonly string[];
  /** Minimum number of supporting, non-simulated evidence items. Defaults to 1 (0 for internal navigation). */
  minSupportingEvidence?: number;
  /** Maximum age for observed evidence. Omit when freshness does not apply. */
  maxEvidenceAgeMs?: number;
  /** Policy reason the action is not permitted in this app; forces decline. */
  prohibitedReason?: string;
};

export type AceDecision = {
  framework: "ACE";
  version: 1;
  action: string;
  domain: AceDomain;
  outcome: AceOutcome;
  reasons: string[];
  nextStep: string;
  authorization: AceAuthorization;
  evidence: {
    supporting: number;
    against: number;
    discounted: number;
  };
  executes: false;
};

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function decideAce(input: AceInput, now = new Date()): AceDecision {
  const reasons: string[] = [];
  const blockers = (input.blockers ?? []).filter(hasText);
  let supporting = 0;
  let against = 0;
  let discounted = 0;

  for (const item of input.evidence) {
    if (!hasText(item.claim) || !hasText(item.source)) {
      discounted += 1;
      reasons.push("An evidence item without a claim or source was not counted.");
      continue;
    }
    if (item.kind === "simulated" || item.kind === "estimated") {
      discounted += 1;
      reasons.push(`${item.kind[0].toUpperCase()}${item.kind.slice(1)} evidence (“${item.claim}”) cannot support an action.`);
      continue;
    }
    if (item.kind === "observed" && input.maxEvidenceAgeMs != null) {
      const at = Date.parse(item.observedAt ?? "");
      if (!Number.isFinite(at) || at > now.getTime() || now.getTime() - at > input.maxEvidenceAgeMs) {
        discounted += 1;
        reasons.push(`Evidence “${item.claim}” is stale, future-dated, or untimestamped.`);
        continue;
      }
    }
    if (item.supports) supporting += 1;
    else against += 1;
  }

  const minimum = input.minSupportingEvidence ?? (input.domain === "internal" ? 0 : 1);
  const base = {
    framework: "ACE" as const,
    version: 1 as const,
    action: input.action,
    domain: input.domain,
    authorization: { ...input.authorization },
    evidence: { supporting, against, discounted },
    executes: false as const,
  };

  if (input.domain === "unsupported") {
    return { ...base, outcome: "decline", reasons: [...reasons, "No supported in-app action matches this request."], nextStep: "Nothing runs. Rephrase the request or handle it outside the app." };
  }
  if (hasText(input.prohibitedReason)) {
    return { ...base, outcome: "decline", reasons: [...reasons, input.prohibitedReason], nextStep: "Nothing runs. This action is outside what this app is permitted to do." };
  }
  if (blockers.length) {
    return { ...base, outcome: "wait", reasons: [...reasons, ...blockers.map((b) => `Blocker: ${b}`)], nextStep: `Clear the blocker first: ${blockers[0]}` };
  }
  if (against > 0 && against >= supporting) {
    return { ...base, outcome: "investigate", reasons: [...reasons, "Evidence against the action is at least as strong as evidence for it."], nextStep: "Resolve the conflicting evidence before deciding." };
  }
  if (supporting < minimum) {
    return { ...base, outcome: "investigate", reasons: [...reasons, `Needs ${minimum} usable supporting evidence item${minimum === 1 ? "" : "s"}; has ${supporting}.`], nextStep: "Gather current, sourced evidence." };
  }
  if ((input.domain === "financial" || input.domain === "external") && !input.authorization.required) {
    return { ...base, outcome: "wait", reasons: [...reasons, "Financial and external actions always require the existing authorization gate."], nextStep: "Route the action through its existing gate." };
  }
  if (input.authorization.required && !input.authorization.granted) {
    return { ...base, outcome: "wait", reasons: [...reasons, `Waiting for ${input.authorization.gate}.`], nextStep: `Provide ${input.authorization.gate}; ACE cannot grant it.` };
  }
  return {
    ...base,
    outcome: "act",
    reasons: [...reasons, input.authorization.required ? `${input.authorization.gate} was granted.` : "No additional authorization is required."],
    nextStep: input.domain === "financial" || input.domain === "external"
      ? "Proceed only through the existing gated screen; ACE itself does not execute."
      : "Proceed with the in-app action.",
  };
}
