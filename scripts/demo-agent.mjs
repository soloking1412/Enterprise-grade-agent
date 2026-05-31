import { AgentMode } from "@hashgraph/hedera-agent-kit";
import {
  coreAccountPlugin,
  coreAccountQueryPlugin,
  coreConsensusPlugin,
  coreConsensusQueryPlugin,
  coreTokenPlugin,
  coreTokenQueryPlugin,
  coreTransactionQueryPlugin
} from "@hashgraph/hedera-agent-kit/plugins";
import { HcsAuditTrailHook } from "@hashgraph/hedera-agent-kit/hooks";
import { MaxRecipientsPolicy, RejectToolPolicy } from "@hashgraph/hedera-agent-kit/policies";
import { HederaLangchainToolkit } from "@hashgraph/hedera-agent-kit-langchain";
import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage } from "@langchain/core/messages";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { pythPlugin, pythPluginToolNames } from "hak-pyth-plugin";
import { z } from "zod";
import { createClient, optionalEnv, requireEnv } from "./common.mjs";

const enterpriseControlsPlugin = {
  name: "hederaops-enterprise-controls",
  version: "0.1.0",
  tools: () => [
    {
      method: "enterprise_validate_payment_tool",
      name: "Validate Enterprise Payment",
      description: "Validates approval, payment cap, recipient, and commercial memo before value moves.",
      parameters: z.object({
        recipientAccountId: z.string(),
        amountHbar: z.number(),
        hbarUsd: z.number(),
        memo: z.string(),
        approvedByUser: z.boolean(),
        maxHbarPerPayment: z.number().default(50)
      }),
      execute: async (_client, _context, params) => ({
        approved:
          params.approvedByUser &&
          params.amountHbar <= params.maxHbarPerPayment &&
          /vendor|invoice|service|payment|receipt/i.test(params.memo),
        approvalId: `HOPS-${Date.now().toString(36).toUpperCase()}`,
        usdValue: Number((params.amountHbar * params.hbarUsd).toFixed(6))
      })
    },
    {
      method: "enterprise_build_audit_record_tool",
      name: "Build Commercial Audit Record",
      description: "Builds a compact JSON payment audit payload before HCS submission.",
      parameters: z.object({}).passthrough(),
      execute: async (_client, _context, params) => ({
        schema: "hederaops.payment.v1",
        ...params,
        createdAt: new Date().toISOString()
      })
    }
  ]
};

const writeTools = [
  "transfer_hbar_tool",
  "create_fungible_token_tool",
  "mint_fungible_token_tool",
  "airdrop_fungible_token_tool",
  "create_non_fungible_token_tool",
  "mint_non_fungible_token_tool",
  "submit_topic_message_tool"
];

const allowedTools = [
  "enterprise_validate_payment_tool",
  "enterprise_build_audit_record_tool",
  ...writeTools,
  "get_hbar_balance_query_tool",
  "get_account_query_tool",
  "get_token_info_query_tool",
  "get_topic_info_query_tool",
  "get_topic_messages_query_tool",
  "get_transaction_record_query_tool",
  pythPluginToolNames.PYTH_LIST_PRICE_FEEDS_TOOL,
  pythPluginToolNames.PYTH_GET_LATEST_PRICE_TOOL,
  pythPluginToolNames.PYTH_GET_LATEST_PRICES_TOOL
];

const blockedTools = [
  "delete_account_tool",
  "update_token_tool",
  "delete_non_fungible_token_allowance_tool",
  "delete_hbar_allowance_tool",
  "delete_topic_tool",
  "update_topic_tool"
];

const network = process.env.HEDERA_NETWORK || "testnet";
const accountId = requireEnv("HEDERA_ACCOUNT_ID");
const auditTopicId = optionalEnv("HCS_AUDIT_TOPIC_ID");
const receiptTokenId = optionalEnv("HEDERA_RECEIPT_TOKEN_ID");
const client = createClient();
const hooks = [new MaxRecipientsPolicy(3), new RejectToolPolicy(blockedTools)];

if (auditTopicId) {
  hooks.push(new HcsAuditTrailHook(writeTools, auditTopicId, client));
}

const toolkit = new HederaLangchainToolkit({
  client,
  configuration: {
    tools: allowedTools,
    plugins: [
      coreAccountPlugin,
      coreAccountQueryPlugin,
      coreTokenPlugin,
      coreTokenQueryPlugin,
      coreConsensusPlugin,
      coreConsensusQueryPlugin,
      coreTransactionQueryPlugin,
      pythPlugin,
      enterpriseControlsPlugin
    ],
    context: {
      accountId,
      mode: network === "mainnet" ? AgentMode.RETURN_BYTES : AgentMode.AUTONOMOUS,
      hooks
    }
  }
});

const receiptInstruction = receiptTokenId
  ? `Use receipt token ${receiptTokenId}, mint exactly 1 unit, then airdrop exactly 1 unit to the recipient.`
  : "If no receipt token exists, create a finite fungible receipt token named HederaOps Payment Receipt with symbol HOPSRCPT, decimals 0, initial supply 1, max supply 100000, and a supply key, then airdrop 1 unit to the recipient.";

const agent = createReactAgent({
  llm: new ChatAnthropic({
    apiKey: requireEnv("ANTHROPIC_API_KEY"),
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
    temperature: 0,
    maxTokens: 1600
  }),
  tools: toolkit.getTools(),
  prompt: [
    "You are HederaOps, an enterprise treasury agent for Hedera.",
    "Call enterprise_validate_payment_tool before moving value.",
    "Check Pyth HBAR/USD before every payment.",
    "Do not invent IDs, prices, or transaction hashes.",
    "Execute approved testnet payments through transfer_hbar_tool.",
    receiptInstruction,
    auditTopicId ? `Submit an HCS audit message to ${auditTopicId}.` : "State that HCS audit is not configured.",
    `Operator account: ${accountId}`,
    `Network: ${network}`
  ].join("\n"),
  version: "v2"
});

const prompt =
  process.env.DEMO_PROMPT ||
  "Check the current HBAR price, then send 1 HBAR to 0.0.123456 as a vendor payment, issue a receipt token, and write the audit record.";

const result = await agent.invoke({
  messages: [new HumanMessage(prompt)]
});

for (const message of result.messages ?? []) {
  const type = message._getType?.();
  if (type === "ai" && message.content) {
    console.log(`\nAgent:\n${typeof message.content === "string" ? message.content : JSON.stringify(message.content)}`);
  }
  if (type === "tool") {
    console.log(`\nTool ${message.name}:\n${message.content}`);
  }
}

client.close();
