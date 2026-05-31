import { AgentMode, type AbstractHook } from "@hashgraph/hedera-agent-kit";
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
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { pythPlugin } from "hak-pyth-plugin";
import { createHederaClient } from "./client";
import { readRuntimeEnv, type HederaRuntimeEnv, type RuntimeEnv } from "./env";
import { enterpriseControlsPlugin } from "./plugins/enterprise-controls";
import { allowedToolMethods, blockedToolMethods, visibleToolLabels, writeToolMethods } from "./tools";
import { buildSystemPrompt } from "./prompt";

export type ToolEvent = {
  name: string;
  label: string;
  status: "requested" | "complete";
  output?: string;
};

export type AgentRunResult = {
  answer: string;
  toolEvents: ToolEvent[];
  network: RuntimeEnv["HEDERA_NETWORK"];
  auditTopicId: string;
};

export async function runTreasuryAgent(message: string): Promise<AgentRunResult> {
  const env = readRuntimeEnv();
  const agent = buildTreasuryAgent(env);
  const result = await agent.invoke({
    messages: [new HumanMessage(message)]
  });
  const messages = Array.isArray(result.messages) ? (result.messages as BaseMessage[]) : [];

  return {
    answer: extractFinalAnswer(messages),
    toolEvents: extractToolEvents(messages),
    network: env.HEDERA_NETWORK,
    auditTopicId: env.HCS_AUDIT_TOPIC_ID || ""
  };
}

export function buildTreasuryToolkit(env: HederaRuntimeEnv) {
  const client = createHederaClient(env);
  const hooks: AbstractHook[] = [
    new MaxRecipientsPolicy(3),
    new RejectToolPolicy([...blockedToolMethods])
  ];

  if (env.HCS_AUDIT_TOPIC_ID) {
    hooks.push(new HcsAuditTrailHook([...writeToolMethods], env.HCS_AUDIT_TOPIC_ID, client));
  }

  return new HederaLangchainToolkit({
    client,
    configuration: {
      tools: [...allowedToolMethods],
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
        accountId: env.HEDERA_ACCOUNT_ID,
        accountPublicKey: env.HEDERA_OPERATOR_PUBLIC_KEY || undefined,
        mode: env.HEDERA_NETWORK === "mainnet" ? AgentMode.RETURN_BYTES : AgentMode.AUTONOMOUS,
        hooks
      }
    }
  });
}

export function buildTreasuryAgent(env: RuntimeEnv) {
  const toolkit = buildTreasuryToolkit(env);
  const tools = toolkit.getTools() as unknown as Parameters<typeof createReactAgent>[0]["tools"];
  const llm = new ChatAnthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    model: env.ANTHROPIC_MODEL,
    temperature: 0,
    maxTokens: 1600
  });

  return createReactAgent({
    llm,
    tools,
    prompt: buildSystemPrompt(env),
    version: "v2"
  });
}

function extractFinalAnswer(messages: BaseMessage[]): string {
  for (const message of [...messages].reverse()) {
    if (message._getType() === "ai") {
      const content = contentToText(message.content);
      if (content.trim()) {
        return content.trim();
      }
    }
  }

  return "The agent completed without a final text response. Check the tool trace for details.";
}

function extractToolEvents(messages: BaseMessage[]): ToolEvent[] {
  const events: ToolEvent[] = [];

  for (const message of messages) {
    const candidate = message as BaseMessage & {
      tool_calls?: Array<{ name?: string }>;
      name?: string;
    };

    if (candidate._getType() === "ai" && Array.isArray(candidate.tool_calls)) {
      for (const call of candidate.tool_calls) {
        if (call.name) {
          events.push(toToolEvent(call.name, "requested"));
        }
      }
    }

    if (candidate._getType() === "tool" && candidate.name) {
      events.push(toToolEvent(candidate.name, "complete", contentToText(candidate.content)));
    }
  }

  return events;
}

function toToolEvent(name: string, status: ToolEvent["status"], output?: string): ToolEvent {
  return {
    name,
    label: visibleToolLabels[name] || name.replaceAll("_", " "),
    status,
    output: output ? compactOutput(output) : undefined
  };
}

function contentToText(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }

  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }

        if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }

        return "";
      })
      .join("");
  }

  return "";
}

function compactOutput(output: string): string {
  const normalized = output.replace(/\s+/g, " ").trim();
  return normalized.length > 220 ? `${normalized.slice(0, 220)}...` : normalized;
}
