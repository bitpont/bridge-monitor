# Bitpont Bridge Monitor

[Open bridge activity on Bitpont.com](https://www.bitpont.com/bridge/#bridgeHistory) · [Read the verification guide](https://www.bitpont.com/help/ai-agents/cross-chain-bridge/) · [Review route fees](https://www.bitpont.com/fees/)

Use the same browser that started the transfer. Under **Your bridge activity**, choose **Check status**. If the order is absent, recover its original identifiers before taking further action. A missing row does not establish failure.

## Check with hosted MCP

[Connect to Bitpont](https://www.bitpont.com/help/ai-agents/connect-bitpont-mcp/) using Streamable HTTP at `https://www.bitpont.com/api/v1/mcp?catalog=compact`. Clients that support `mcpServers` can merge the [Bitpont entry](examples/client.json) into their settings once. Leave credentials out of the configuration.

Keep `?catalog=compact` for this example. It exposes three helpers, including a dispatcher. For schema inspection, allow only `bitpont_getTool` and keep `bitpont_callTool` disabled. Changing the catalogue does not restrict permissions.

Try this discovery request first. It sends only a tool name.

> Use `bitpont_getTool` to inspect `bitpont_bridgeStatus`. Show the required inputs, scope and read-only hint. Stop before calling `bitpont_callTool`.

For direct deBridge orders, inspect `bitpont_bridgeStatus`. It expects `sourceChain`, `destinationChain`, `orderId` and `sourceTxHash`. Check the exact route before approving a status lookup. Never start a second transfer to refresh a pending one.

| Evidence | Hosted capability | What to check |
| --- | --- | --- |
| Delivery | `bitpont_bridgeStatus` | Match both networks and the original source transaction. Wait for destination delivery. |
| Fee progress | `bitpont_bridgeFeeFollow` | Follow the source order to its latest collection state. |
| EVM credit | `bitpont_bridgeFeeReceipt` | Check order creation and any required claim evidence. |
| Solana credit | `bitpont_solBridgeFeeReceipt` | Verify a finalized withdrawal and matching beneficiary credit. |

A delivery can finish before the fee settles. Keep an unresolved claim pending. The direct deBridge estimate already includes the Bitpont fee. Avoid counting it a second time.

Review the exact tool and arguments before approving each lookup. Stop if the scope or fields differ, or if Bitpont is unavailable. Use Bitpont.com for private details. Keep secrets, receipts and wallet data out of prompts and GitHub.

## Moving from the offline version

The current branch replaces the offline CLI, library and calculator with links and connection settings. The HTML page makes no requests before you choose a link and accepts no data. Existing [v0.2.0 releases](https://github.com/bitpont/bridge-monitor/releases/tag/v0.2.0) and the [MIT notice](LICENSE) remain unchanged. Historical calculations cannot certify Bitpont settlement.

[Recovery guide](https://www.bitpont.com/developers/agent-recovery/) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)
