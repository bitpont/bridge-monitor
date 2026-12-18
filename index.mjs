// All amounts are base units of a single specific asset. Never mix the two legs.
const uint = /^(?:0|[1-9][0-9]{0,255})$/;

function requireId(value, field) {
  if (typeof value !== "string" || !value || value.trim() !== value || /[\x00-\x1f\x7f]/.test(value)) {
    throw new TypeError(`Expected an exact identifier for ${field}`);
  }
}

function checkLeg(leg, name) {
  for (const key of ["network", "token", "account"]) requireId(leg?.[key], `${name}.${key}`);
  if (typeof leg.amount !== "string" || !uint.test(leg.amount) || leg.amount === "0") {
    throw new TypeError(`${name}.amount must be a positive base-unit integer string`);
  }
}

function checkTime(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Invalid epoch milliseconds");
}

function validateEvent(event, transfer, asOfMs) {
  if (!["source", "delivery", "refund"].includes(event?.kind)) {
    throw new TypeError("Unknown observation kind");
  }
  checkLeg(event, "observation");
  requireId(event.txHash, "txHash");
  checkTime(event.observedAtMs);
  if (event.observedAtMs < transfer.submittedAtMs || event.observedAtMs > asOfMs) {
    throw new RangeError("Observation outside the evaluation window");
  }
  if (!Number.isSafeInteger(event.eventIndex) || event.eventIndex < 0 ||
      typeof event.finalized !== "boolean") {
    throw new TypeError("Expected a non-negative event index and boolean finality");
  }
  const leg = event.kind === "delivery" ? transfer.destination : transfer.source;
  if (event.transferId !== transfer.id || event.sourceTxHash !== transfer.source.txHash ||
      event.network !== leg.network || event.token !== leg.token || event.account !== leg.account) {
    throw new RangeError("Observation does not match the transfer and asset identity");
  }
  if (event.kind === "source" &&
      (event.txHash !== transfer.source.txHash || event.amount !== transfer.source.amount)) {
    throw new RangeError("Source event does not match the original transaction and amount");
  }
}

// A repeated provider observation is not another payment. Compare the full history
// of each event so an older conflicting observation cannot disappear after sorting.
function reconcileEvents(transfer, observations, asOfMs) {
  const events = new Map();
  for (const event of observations) {
    validateEvent(event, transfer, asOfMs);
    const { network, txHash, eventIndex, kind, amount, finalized, observedAtMs } = event;
    const key = JSON.stringify([network, txHash, eventIndex]);
    const prior = events.get(key);
    if (prior) {
      if (prior.kind !== kind || prior.amount !== amount) {
        throw new RangeError("Conflicting evidence for the same event");
      }
      if (prior.finalized !== finalized && prior.observedAtMs === observedAtMs) {
        throw new RangeError("Conflicting finality at the same time");
      }
      if (prior.finalized && !finalized) throw new RangeError("Event lost finality");
    }
    events.set(key, { network, txHash, eventIndex, kind, amount, finalized, observedAtMs });
  }
  return [...events.values()];
}

/** Evaluate one transfer at a caller-supplied time. No clock or network access. */
export function monitorBridge({ transfer, observations, asOfMs }) {
  requireId(transfer?.id, "transfer.id");
  const { source, destination, submittedAtMs, deadlineMs } = transfer;
  checkLeg(source, "source");
  checkLeg(destination, "destination");
  requireId(source.txHash, "source.txHash");
  if (source.network === destination.network) throw new RangeError("Expected distinct networks");
  for (const value of [submittedAtMs, deadlineMs, asOfMs]) checkTime(value);
  if (deadlineMs <= submittedAtMs || asOfMs < submittedAtMs) {
    throw new RangeError("Expected a later deadline and an evaluation at or after submission");
  }
  if (!Array.isArray(observations)) throw new TypeError("Expected an observations array");
  const ordered = observations.toSorted((a, b) => a?.observedAtMs - b?.observedAtMs);
  const evidence = reconcileEvents(transfer, ordered, asOfMs);
  const sources = evidence.filter(event => event.kind === "source");
  if (sources.length > 1) throw new RangeError("Multiple distinct source events");
  const sourceFinalized = sources[0]?.finalized === true;
  const deliveries = evidence.filter(event => event.kind === "delivery");
  const refunds = evidence.filter(event => event.kind === "refund");
  const total = events => events.reduce((n, e) => e.finalized ? n + BigInt(e.amount) : n, 0n);
  const delivered = total(deliveries);
  const refunded = total(refunds);
  const expected = BigInt(destination.amount);
  const sent = BigInt(source.amount);

  let state;
  if ((deliveries.length && refunds.length) || refunded > sent) state = "review";
  else if (!sourceFinalized) state = "incomplete";
  else if (delivered >= expected) state = "delivered";
  else if (refunded === sent) state = "refunded";
  else if (delivered || refunded) state = "partial";
  else if (asOfMs >= deadlineMs) state = "delayed";
  else state = "pending";

  return {
    transferId: transfer.id, sourceTxHash: source.txHash, state, asOfMs,
    elapsedMs: asOfMs - submittedAtMs,
    deadlineReached: asOfMs >= deadlineMs,
    sourceFinalized,
    delivery: {
      network: destination.network, token: destination.token, account: destination.account,
      minimum: destination.amount, finalizedAmount: String(delivered)
    },
    refund: {
      network: source.network, token: source.token, account: source.account,
      original: source.amount, finalizedAmount: String(refunded)
    },
    evidence
  };
}
