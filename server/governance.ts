export type WorkState =
  | "planned"
  | "attempted"
  | "blocked"
  | "implemented-untested"
  | "failed"
  | "verified-operational"
  | "verified-complete";

export type DataKind = "observed" | "estimated" | "simulated";

export type GovernanceClaim = {
  id: string;
  claim: string;
  state: WorkState;
  significant?: boolean;
  source?: string;
  observedAt?: string;
  testEvidence?: string[];
  assumptions?: string[];
  blockers?: string[];
  nextAction?: string;
  verification?: {
    method: string;
    checkedAt: string;
    outcome: "pass" | "fail";
    independent: boolean;
  };
  acceptanceCriteria?: Array<{
    criterion: string;
    passed: boolean;
    evidence?: string;
  }>;
  data?: {
    kind: DataKind;
    reportedAs: "observed" | "estimated" | "simulated" | "live";
    sourceTimestamp: string;
    checkedAt: string;
    maxAgeMs: number;
  };
};

export type GovernanceAssessment = {
  id: string;
  accepted: boolean;
  issues: string[];
  alerts: string[];
};

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isTimestamp(value: unknown): value is string {
  return hasText(value) && Number.isFinite(Date.parse(value));
}

function isVerifiedState(state: WorkState): boolean {
  return state === "verified-operational" || state === "verified-complete";
}

export function assessGovernanceClaim(claim: GovernanceClaim): GovernanceAssessment {
  const issues: string[] = [];
  const alerts: string[] = [];
  const significant = claim.significant === true || isVerifiedState(claim.state);

  if (!hasText(claim.id)) issues.push("A stable claim id is required.");
  if (!hasText(claim.claim)) issues.push("A plain-language claim is required.");

  if (significant) {
    if (!hasText(claim.source)) issues.push("Significant claims require a source.");
    if (!isTimestamp(claim.observedAt)) issues.push("Significant claims require a valid observation timestamp.");
    if (!claim.testEvidence?.some(hasText)) issues.push("Significant claims require test or check evidence.");
    if (!Array.isArray(claim.assumptions)) issues.push("Significant claims must list assumptions, including an empty list.");
    if (!Array.isArray(claim.blockers)) issues.push("Significant claims must list blockers, including an empty list.");
    if (!hasText(claim.nextAction)) issues.push("Significant claims require a next action or an explicit 'none'.");
  }

  if (claim.state === "blocked" || claim.state === "failed") {
    const status = claim.state === "failed" ? "Failure" : "Blocker";
    alerts.push(`${status}: ${claim.claim}${hasText(claim.nextAction) ? ` Next: ${claim.nextAction}` : " Next action is missing."}`);
    if (!claim.blockers?.some(hasText)) issues.push(`${claim.state} work must name its blocker or failure.`);
    if (!hasText(claim.nextAction)) issues.push(`${claim.state} work must state the next action.`);
  }

  if (isVerifiedState(claim.state)) {
    const verification = claim.verification;
    if (!verification || !hasText(verification.method) || !isTimestamp(verification.checkedAt)) {
      issues.push("Verified claims require a timestamped verification method.");
    }
    if (verification?.outcome !== "pass") issues.push("Verified claims require a passing verification result.");
    if (verification?.independent !== true) issues.push("Verified claims require independent verification.");
  }

  if (claim.state === "verified-operational" && !claim.testEvidence?.some(hasText)) {
    issues.push("Operational status requires fresh runtime or service-check evidence.");
  }

  if (claim.state === "verified-complete") {
    if (!claim.acceptanceCriteria?.length) {
      issues.push("Verified completion requires explicit acceptance criteria.");
    } else if (claim.acceptanceCriteria.some((item) => !item.passed || !hasText(item.evidence))) {
      issues.push("Every completion criterion must pass with evidence.");
    }
  }

  if (claim.data) {
    const sourceTime = Date.parse(claim.data.sourceTimestamp);
    const checkedTime = Date.parse(claim.data.checkedAt);
    if (!Number.isFinite(sourceTime) || !Number.isFinite(checkedTime) || claim.data.maxAgeMs < 0) {
      issues.push("Data freshness metadata is invalid.");
    } else if (
      claim.data.reportedAs === "live" &&
      (claim.data.kind !== "observed" || checkedTime - sourceTime > claim.data.maxAgeMs || sourceTime > checkedTime)
    ) {
      issues.push("Stale, future-dated, estimated, or simulated data cannot be reported as live.");
    }
    if (
      (claim.data.kind === "simulated" || claim.data.kind === "estimated") &&
      (claim.data.reportedAs === "observed" || claim.data.reportedAs === "live")
    ) {
      issues.push(`${claim.data.kind} data cannot be reported as observed or live.`);
    }
  }

  return { id: claim.id, accepted: issues.length === 0, issues, alerts };
}

export function assessGovernanceClaims(claims: readonly GovernanceClaim[]): GovernanceAssessment[] {
  return claims.map(assessGovernanceClaim);
}

/**
 * AlfonzoCore S3 failure rule applied to claims: when the shared activity log is
 * failing, nothing can be proven to have happened, so no claim may be accepted as
 * verified. Memory degradation is surfaced as an alert. This only adds checks; it
 * never accepts a claim the base assessment rejected.
 */
export function assessGovernanceClaimWithContinuity(
  claim: GovernanceClaim,
  continuity: { logging: "ok" | "failed"; memory: "ok" | "degraded" },
): GovernanceAssessment {
  const base = assessGovernanceClaim(claim);
  const issues = [...base.issues];
  const alerts = [...base.alerts];
  if (continuity.logging === "failed") {
    alerts.push("Degraded: activity logging failed; continuity of history is broken.");
    if (isVerifiedState(claim.state)) issues.push("Verified claims cannot be accepted while activity logging is failing.");
  }
  if (continuity.memory === "degraded") alerts.push("Degraded: shared memory could not be read; context may be incomplete.");
  return { id: base.id, accepted: issues.length === 0, issues, alerts };
}
