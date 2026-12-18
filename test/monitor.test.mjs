import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { monitorBridge } from "../index.mjs";
import partial from "../examples/partial.json" with { type: "json" };
import refund from "../examples/refunded.json" with { type: "json" };

const [source, delivery] = partial.observations;
const returned = refund.observations[1];
const check = (...observations) => monitorBridge({ ...partial, observations });
const { deadlineMs, submittedAtMs } = partial.transfer;

test("missing or unfinalized source keeps a delivery incomplete", () => {
  for (const result of [check(), check(delivery), check({ ...source, finalized: false }, delivery)]) {
    assert.equal(result.state, "incomplete");
    assert.equal(result.sourceFinalized, false);
    assert.equal(result.deadlineReached, true);
  }
});

test("deadline is inclusive, but a delayed observation is no proof of failure", () => {
  const snapshot = { ...partial, observations: [source] };
  assert.equal(monitorBridge({ ...snapshot, asOfMs: deadlineMs - 1 }).state, "pending");
  const due = monitorBridge({ ...snapshot, asOfMs: deadlineMs });
  assert.equal(due.state, "delayed");
  assert.equal(due.elapsedMs, deadlineMs - submittedAtMs);
  assert.equal(check(source, { ...delivery, finalized: false }).state, "delayed");
});

test("retains two denominations and an overdue partial delivery", () => {
  const result = monitorBridge(partial);
  assert.equal(result.state, "partial");
  assert.equal(result.deadlineReached, true);
  assert.equal(result.delivery.finalizedAmount, delivery.amount);
  assert.equal(result.refund.finalizedAmount, "0");
  assert.equal(result.refund.original, source.amount);
  assert.notEqual(result.refund.token, result.delivery.token);
});

test("distinct indices in one transaction count, repeated observations do not", () => {
  const extra = { ...delivery, eventIndex: 2, amount: "38999999999999999999" };
  const duplicate = { ...delivery, observedAtMs: delivery.observedAtMs + 4 };
  const earlier = { ...delivery, observedAtMs: delivery.observedAtMs - 1, finalized: false };
  const original = [duplicate, extra, source, earlier, delivery];
  const result = check(...original);
  assert.equal(result.state, "partial");
  assert.equal(result.delivery.finalizedAmount, "98999999999999999999");
  assert.equal(result.evidence.length, 3);
  assert.equal(check(...original, { ...delivery, amount: "1", eventIndex: 3 }).state, "delivered");
  assert.equal(check(source, { ...delivery, amount: "99000000000000000001" }).state, "delivered");
});

test("refund is compared only with the source amount", () => {
  assert.equal(monitorBridge(refund).state, "refunded");
  assert.equal(check(source, { ...returned, amount: "1" }).state, "partial");
  assert.equal(check(source, { ...returned, amount: "100000001" }).state, "review");
  assert.equal(check(source, delivery, returned).state, "review");
  assert.equal(check(source, { ...delivery, finalized: false }, returned).state, "review");
});

test("rejects foreign event identities, including same ticker on the wrong network", () => {
  for (const key of ["transferId", "sourceTxHash", "network", "token", "account"]) {
    assert.throws(() => check(source, { ...delivery, [key]: "other" }), /identity/);
  }
  assert.throws(() => check({ ...source, txHash: "other" }), /Source event/);
  assert.throws(() => check({ ...source, amount: "100" }), /Source event/);
  assert.throws(() => check(source, { ...source, eventIndex: 9 }), /Multiple distinct/);
  assert.throws(() => check(source, { ...returned, account: "other" }), /identity/);
});

test("rejects changed amounts, contradictory finality and finality regressions", () => {
  assert.throws(() => check(source, delivery, { ...delivery, amount: "1" }), /Conflicting/);
  assert.throws(() => check(source, delivery, { ...delivery, finalized: false }), /Conflicting/);
  const later = { ...delivery, finalized: false, observedAtMs: delivery.observedAtMs + 1 };
  assert.throws(() => check(source, later, delivery), /lost finality/);
});

test("rejects observations outside the supplied window and invalid clocks", () => {
  for (const observedAtMs of [submittedAtMs - 1, partial.asOfMs + 1, 0.1, Infinity]) {
    assert.throws(() => check({ ...source, observedAtMs }), RangeError);
  }
  assert.throws(() => monitorBridge({ ...partial, asOfMs: submittedAtMs - 1 }), RangeError);
  const transfer = { ...partial.transfer, deadlineMs: submittedAtMs };
  assert.throws(() => monitorBridge({ ...partial, transfer }), RangeError);
});

test("rejects ambiguous raw values, event IDs and finality", () => {
  for (const amount of [0, "0", "012", "1.2", "-1", "1e10", "9".repeat(257)]) {
    assert.throws(() => check(source, { ...delivery, amount }), TypeError);
  }
  for (const patch of [{ account: " padded" }, { finalized: 1 }, { eventIndex: -1 }, { kind: "swap" }]) {
    assert.throws(() => check(source, { ...delivery, ...patch }), TypeError);
  }
});

test("evaluation leaves input unchanged and never exports unrecognized fields", () => {
  const input = structuredClone(partial);
  input.observations.reverse();
  input.observations[0].note = "local data";
  const before = structuredClone(input);
  const result = monitorBridge(input);
  assert.deepEqual(input, before);
  assert.ok(!JSON.stringify(result).includes("local data"));
});

test("CLI reads one JSON input and fails closed on malformed data", () => {
  const run = input => spawnSync(process.execPath, ["cli.mjs", "-"], {
    cwd: new URL("../", import.meta.url), input, encoding: "utf8"
  });
  const result = run(JSON.stringify(partial));
  assert.equal(result.status, 0);
  assert.deepEqual(JSON.parse(result.stdout), monitorBridge(partial));
  const invalid = run("{}");
  assert.equal(invalid.status, 1);
  assert.equal(invalid.stdout, "");
});
