/** Amounts are positive decimal strings in the token's smallest unit. */
export interface Leg {
  network: string;
  token: string;
  account: string;
  amount: string;
}

export interface Transfer {
  id: string;
  submittedAtMs: number;
  deadlineMs: number;
  source: Leg & { txHash: string };
  /** amount is the expected minimum after fees. */
  destination: Leg;
}

export interface Observation extends Leg {
  transferId: string;
  sourceTxHash: string;
  kind: "source" | "delivery" | "refund";
  txHash: string;
  eventIndex: number;
  finalized: boolean;
  observedAtMs: number;
}

export interface BridgeInput {
  transfer: Transfer;
  observations: readonly Observation[];
  asOfMs: number;
}

export type BridgeState =
  | "incomplete" | "pending" | "delayed" | "partial"
  | "delivered" | "refunded" | "review";

export interface BridgeReport {
  transferId: string;
  sourceTxHash: string;
  state: BridgeState;
  asOfMs: number;
  elapsedMs: number;
  deadlineReached: boolean;
  sourceFinalized: boolean;
  delivery: Omit<Leg, "amount"> & { minimum: string; finalizedAmount: string };
  refund: Omit<Leg, "amount"> & { original: string; finalizedAmount: string };
  evidence: Array<Pick<Observation,
    "network" | "txHash" | "eventIndex" | "kind" | "amount" | "finalized" | "observedAtMs"
  >>;
}

export function monitorBridge(input: BridgeInput): BridgeReport;
