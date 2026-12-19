# Bitpont Bridge Monitor

Reconcile one cross-chain transfer from observations you already have. The
monitor separates partial delivery, a missed deadline and a source refund.
It runs offline in Node.js 24+ with no dependencies. It never requests a
quote, polls a provider, signs a message or sends a transaction.

## Use with Bitpont

[Compare bridge routes ↗](https://www.bitpont.com/bridge/?utm_source=github&utm_medium=readme&utm_campaign=bridge-monitor) · [Partner integrations](https://www.bitpont.com/business/?utm_source=github&utm_medium=readme&utm_campaign=bridge-monitor&utm_content=partner)

Review destination amounts and fees for a new transfer. If an earlier transfer is unresolved, [track delivery on Bitpont](https://www.bitpont.com/bridge/#bridgeHistory) before starting another transfer.

The local analysis is free. [Route and network fees](https://www.bitpont.com/fees/) can apply when you transact. The links include this project’s campaign name and carry no receipt or wallet data.

## Offline demo

[**Download the interactive demo**](https://github.com/bitpont/bridge-monitor/releases/download/v0.2.0/Bitpont-Bridge-Monitor.html) and open the file in a browser. Move through four simulated transfers or check your own JSON. The timeline shows when a payment becomes overdue, arrives in full or returns to the sender. The browser accepts up to 200 events within a year and 200,000 characters.

[![An overdue bridge transfer has delivered 60 of 99 minimum tokens](demo/preview.png)](https://github.com/bitpont/bridge-monitor/releases/download/v0.2.0/Bitpont-Bridge-Monitor.html)

The demo works offline. Run `node demo/build.mjs` to rebuild it or `node demo/build.mjs --check` to verify it against the library and fixtures.

## Replay the examples

Run from the repository root. Both fixtures are synthetic.

```sh
node cli.mjs examples/partial.json
node cli.mjs examples/refunded.json
node --test
```

The first transfer received 60 of a minimum 99 destination tokens at the
fixture's 18-decimal scale. The deadline passed, so the report returns
`state: "partial"` and `deadlineReached: true`. The second shows a complete
refund of 100,000,000 **source** base units. No decimal conversion is needed.

Pass a file path or `-` for standard input. A valid report, including
`review`, exits with code 0. Invalid evidence exits with code 1.

## Use the library

```js
import { monitorBridge } from "./index.mjs";
import input from "./examples/partial.json" with { type: "json" };

const report = monitorBridge(input);
console.log(report.state, report.delivery.finalizedAmount);
// partial 60000000000000000000
```

## Prepare the evidence

Use the [sample input](examples/partial.json) and [TypeScript definitions](index.d.mts)
as the local format. Normalize a single transfer before calling the monitor.

- Save the original transfer ID, source transaction hash and submission time.
  On each leg, supply a canonical network ID, token contract or mint ID and
  account. The source account is also the expected refund account. Use exact,
  case-sensitive identifiers consistently. A symbol alone cannot identify a token.
- Set `source.amount` to the amount sent and `destination.amount` to the
  minimum acceptable amount after fees. Both are positive base-unit strings
  with up to 256 digits and no leading zeros. Each amount stays in its own asset.
- Supply `source`, `delivery` or `refund` observations with the same transfer ID
  and source hash. `eventIndex` is the event's stable index within its transaction.
  Use the same index when observing that event again. Mark `finalized` according
  to your verified evidence. The monitor cannot authenticate that flag or the
  link between chains.
- Use Unix milliseconds for every clock. Supply `asOfMs` explicitly. Observations
  must fall between submission and that time, inclusive. The deadline is a
  caller-defined alert threshold. `deadlineReached` compares the evaluation
  clock with the deadline, even when a transfer has finished.

## Read the result

| State | Interpretation |
| --- | --- |
| `incomplete` | No finalized source event anchors the transfer. |
| `pending` | The source is finalized and the deadline is still ahead. No finalized delivery or refund has been seen. |
| `delayed` | The deadline arrived without a finalized delivery or refund after a finalized source event. |
| `partial` | A finalized delivery is below the minimum or a refund is below the sent amount. |
| `delivered` | Finalized destination amounts meet or exceed the minimum. |
| `refunded` | Finalized source refunds equal the amount sent. |
| `review` | There is evidence on both return and delivery paths, even if pending, or finalized refunds exceed the amount sent. |

`review` takes precedence. Fee deductions can leave a refund classified as
`partial`. Inspect the transfer terms before drawing a conclusion. A delay
alone gives no reason to repeat a transfer.

Events are identified by network, transaction hash and event index. The latest
observation for each appears in `evidence`. Only finalized amounts count toward
totals. The function throws on conflicting identities, changed event amounts,
ambiguous source events, invalid clocks or lost finality. Reconcile those
records at the source before rerunning.

[MIT license](LICENSE)

[Contribute](CONTRIBUTING.md) · [Security](SECURITY.md)
