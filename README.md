# HederaOps Treasury Agent

Enterprise-grade Hedera Agent Kit submission for the AI bounty: a treasury agent that checks live Pyth HBAR pricing, executes vendor payments, issues receipt tokens, and writes immutable audit records to HCS.

The project includes two demo paths:

- Guided workflow: deterministic API/UI path that guarantees the exact bounty tool sequence.
- Agent chat: natural-language path using the same constrained Hedera Agent Kit toolkit.

## Bounty Fit

| Requirement | Implementation |
| --- | --- |
| Hedera Agent Kit | `@hashgraph/hedera-agent-kit` v4 with LangChain toolkit |
| 2+ non-query tools | `transfer_hbar_tool`, token create/mint, `airdrop_fungible_token_tool`, `submit_topic_message_tool` |
| Real commercial transaction | Vendor payment flow with price quote, HBAR transfer, receipt token, audit log |
| Third-party plugin | `hak-pyth-plugin` for live Pyth price feeds |
| Custom plugin | `hederaops-enterprise-controls` validates payment controls and builds audit payloads |
| Enterprise posture | Tool allowlist, max-recipient policy, reject policy, HCS audit hook, guided execution |
| Mainnet safety | `AgentMode.RETURN_BYTES` on mainnet, autonomous execution only on testnet |

## Stack

- Next.js App Router
- Hedera Agent Kit JS v4
- Hedera Agent Kit LangChain
- Anthropic Claude via LangChain
- Pyth plugin for price feeds
- Custom enterprise controls plugin
- Hedera Consensus Service audit trail

## Setup

Create a Hedera testnet account at the Hedera developer portal, then copy `.env.example` to `.env.local`.

```bash
npm install
cp .env.example .env.local
```

Required values:

```env
HEDERA_ACCOUNT_ID=0.0.xxxxx
HEDERA_PRIVATE_KEY=replace-with-testnet-private-key
HEDERA_NETWORK=testnet
```

Add `ANTHROPIC_API_KEY` only for the chat agent. The guided workflow can run the bounty transaction sequence without an LLM key.

```env
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-4-5-20250929
```

Create the HCS audit topic:

```bash
npm run create:audit-topic
```

Paste the printed `HCS_AUDIT_TOPIC_ID` into `.env.local`.

Start the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Demo Prompt

Use the "Vendor payment workflow" card in the UI for the most reliable bounty demo. Replace the recipient with a real testnet account, check approval, then execute.

Chat prompt option:

```text
Check the current HBAR price, then send 1 HBAR to 0.0.123456 as a vendor payment, issue a receipt token, and write the audit record.
```

Expected tool sequence:

```text
enterprise_validate_payment_tool
pyth_get_latest_price
transfer_hbar_tool
create_fungible_token_tool or mint_fungible_token_tool
airdrop_fungible_token_tool
enterprise_build_audit_record_tool
submit_topic_message_tool
HcsAuditTrailHook
```

## Useful Scripts

```bash
npm run inspect:tools
npm run create:audit-topic
npm run demo:agent
npm run typecheck
npm run lint
npm run build
```

`DEMO_PROMPT="..." npm run demo:agent` runs the agent from the terminal.

The guided workflow endpoint is:

```http
POST /api/workflows/vendor-payment
```

Payload:

```json
{
  "recipientAccountId": "0.0.123456",
  "amountHbar": 1,
  "memo": "vendor service payment",
  "approved": true
}
```

## Receipt Token Mode

If `HEDERA_RECEIPT_TOKEN_ID` is empty, the agent creates a finite fungible receipt token during the demo and airdrops the initial receipt to the recipient. If you want repeatable mints against one receipt token, create a token once and set:

```env
HEDERA_RECEIPT_TOKEN_ID=0.0.xxxxx
```

## Safety Model

The agent registers only the tools needed for the bounty workflow. It does not expose account deletion, token wipe/freeze, or topic deletion. Testnet uses autonomous execution for demo speed. Mainnet switches to return-bytes mode so a human can review and sign before value moves.

The deterministic guided workflow is the recommended recording path because it proves the same commercial sequence every time:

1. Enterprise controls plugin validates recipient, amount, memo, and explicit approval.
2. Pyth plugin checks HBAR/USD.
3. Hedera Agent Kit transfers HBAR to the vendor.
4. Hedera Agent Kit creates or mints the receipt token.
5. Hedera Agent Kit airdrops the receipt to the vendor.
6. Enterprise controls plugin builds a compact audit payload.
7. Hedera Agent Kit writes the audit payload to HCS.

## Submission Checklist

- Public GitHub repo
- Live deployment URL or X demo video
- At least one successful testnet payment transaction
- Receipt token create or mint transaction
- HCS audit topic HashScan link
- GitHub feedback issue filed with Hedera Agent Kit
- Submit before Sunday 23:59 UTC at the bounty portal
