/**
 * Money Bot labels shared by the server and the desk.
 * The stake floor is chosen from the list below and is not used to raise a stake.
 * Polymarket stays scan-only. Quarter-Kelly sizing stays in pricing.ts.
 */

export const ALLOWED_STAKE_FLOORS = [0, 1, 5, 10, 15, 20, 25] as const;
export const DEFAULT_STAKE_FLOOR = 0;
export const STAKE_FLOOR_NOTE = "No minimum by default. Quarter-Kelly sets the stake. A pick below a chosen floor is skipped, never raised";

export const POLYMARKET_BADGE = "Manual Review Only — Auto-Execution Parked";
export const POLYMARKET_KEYLESS_NOTE = "Polymarket scanning uses public keyless endpoints only. No API key is required or requested. Auto-execution stays parked.";
export const CLOB_TOKEN_WARNING = "No CLOB token id on this pick. Shown as scan-only. Nothing is sent.";
