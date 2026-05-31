import { z } from "zod";

const accountIdSchema = z.string().regex(/^0\.0\.\d+$/);
const networkSchema = z.enum(["testnet", "mainnet", "previewnet"]).default("testnet");
const privateKeySchema = z.string().regex(/^(0x)?[0-9a-fA-F]{64,}$/);

const hederaEnvSchema = z.object({
  HEDERA_ACCOUNT_ID: accountIdSchema,
  HEDERA_PRIVATE_KEY: privateKeySchema,
  HEDERA_NETWORK: networkSchema,
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-4-5"),
  HCS_AUDIT_TOPIC_ID: accountIdSchema.optional().or(z.literal("")),
  HEDERA_RECEIPT_TOKEN_ID: accountIdSchema.optional().or(z.literal("")),
  HEDERA_OPERATOR_PUBLIC_KEY: z.string().optional().or(z.literal(""))
});

const agentEnvSchema = hederaEnvSchema.extend({
  ANTHROPIC_API_KEY: z.string().min(10)
});

export type HederaRuntimeEnv = z.infer<typeof hederaEnvSchema>;
export type RuntimeEnv = z.infer<typeof agentEnvSchema>;
export type HederaNetwork = HederaRuntimeEnv["HEDERA_NETWORK"];

export class RuntimeEnvError extends Error {
  issues: string[];

  constructor(issues: string[]) {
    super("Runtime environment is not ready");
    this.name = "RuntimeEnvError";
    this.issues = issues;
  }
}

export function readRuntimeEnv(): RuntimeEnv {
  const parsed = agentEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    throw new RuntimeEnvError(parsed.error.issues.map((issue) => issue.path.join(".")));
  }

  return parsed.data;
}

export function readHederaRuntimeEnv(): HederaRuntimeEnv {
  const parsed = hederaEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    throw new RuntimeEnvError(parsed.error.issues.map((issue) => issue.path.join(".")));
  }

  return parsed.data;
}

export function readRuntimeStatus() {
  const hedera = hederaEnvSchema.safeParse(process.env);
  const agent = agentEnvSchema.safeParse(process.env);

  if (!hedera.success) {
    return {
      ready: false,
      chatReady: false,
      network: process.env.HEDERA_NETWORK || "testnet",
      missing: hedera.error.issues.map((issue) => issue.path.join(".")),
      chatMissing: agent.success ? [] : agent.error.issues.map((issue) => issue.path.join(".")),
      auditTopicId: process.env.HCS_AUDIT_TOPIC_ID || "",
      receiptTokenId: process.env.HEDERA_RECEIPT_TOKEN_ID || ""
    };
  }

  return {
    ready: true,
    chatReady: agent.success,
    network: hedera.data.HEDERA_NETWORK,
    missing: [],
    chatMissing: agent.success ? [] : agent.error.issues.map((issue) => issue.path.join(".")),
    auditTopicId: hedera.data.HCS_AUDIT_TOPIC_ID || "",
    receiptTokenId: hedera.data.HEDERA_RECEIPT_TOKEN_ID || ""
  };
}
