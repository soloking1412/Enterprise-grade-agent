import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readHederaRuntimeEnv, type HederaRuntimeEnv } from "./env";
import { buildTreasuryToolkit } from "./agent";
import {
  ENTERPRISE_BUILD_AUDIT_RECORD_TOOL,
  ENTERPRISE_VALIDATE_PAYMENT_TOOL
} from "./plugins/enterprise-controls";

export const vendorPaymentSchema = z.object({
  recipientAccountId: z.string().regex(/^0\.0\.\d+$/),
  amountHbar: z.number().positive().max(50),
  memo: z.string().min(3).max(100),
  approved: z.literal(true)
});

export type VendorPaymentRequest = z.infer<typeof vendorPaymentSchema>;

export type WorkflowStep = {
  method: string;
  label: string;
  status: "complete" | "skipped";
  result: unknown;
};

export type VendorPaymentResult = {
  workflowId: string;
  network: HederaRuntimeEnv["HEDERA_NETWORK"];
  recipientAccountId: string;
  amountHbar: number;
  hbarUsd: number;
  usdValue: number;
  receiptTokenId: string;
  auditTopicId: string;
  steps: WorkflowStep[];
  summary: string;
};

type HederaApi = ReturnType<ReturnType<typeof buildTreasuryToolkit>["getHederaAgentKitAPI"]>;

export async function executeVendorPaymentWorkflow(input: VendorPaymentRequest): Promise<VendorPaymentResult> {
  const env = readHederaRuntimeEnv();
  const api = buildTreasuryToolkit(env).getHederaAgentKitAPI() as HederaApi;
  const workflowId = randomUUID();
  const steps: WorkflowStep[] = [];

  const priceResult = await runStep(api, "pyth_get_latest_price", "Pyth HBAR/USD price", {
    symbol: "HBAR/USD"
  });
  steps.push(priceResult.step);

  const hbarUsd = extractHbarUsd(priceResult.output);
  const validationResult = await runStep(api, ENTERPRISE_VALIDATE_PAYMENT_TOOL, "Enterprise payment controls", {
    recipientAccountId: input.recipientAccountId,
    amountHbar: input.amountHbar,
    hbarUsd,
    memo: input.memo,
    approvedByUser: input.approved,
    maxHbarPerPayment: 50
  });
  steps.push(validationResult.step);

  const validation = validationResult.output as { approved?: boolean; approvalId?: string; reasons?: string[] };

  if (!validation.approved) {
    throw new Error(validation.reasons?.join(" ") || "Enterprise payment controls rejected the workflow.");
  }

  const transferResult = await runStep(api, "transfer_hbar_tool", "HBAR vendor payment", {
    transfers: [
      {
        accountId: input.recipientAccountId,
        amount: input.amountHbar
      }
    ],
    transactionMemo: input.memo
  });
  steps.push(transferResult.step);

  const receiptResult = await issueReceipt(api, env, input, steps);
  const auditRecordResult = await runStep(api, ENTERPRISE_BUILD_AUDIT_RECORD_TOOL, "Commercial audit payload", {
    workflowId,
    network: env.HEDERA_NETWORK,
    operatorAccountId: env.HEDERA_ACCOUNT_ID,
    recipientAccountId: input.recipientAccountId,
    amountHbar: input.amountHbar,
    hbarUsd,
    memo: input.memo,
    approvalId: validation.approvalId || workflowId,
    transferResult: transferResult.output,
    receiptResult: receiptResult.receipt,
    receiptAirdropResult: receiptResult.airdrop
  });
  steps.push(auditRecordResult.step);

  if (env.HCS_AUDIT_TOPIC_ID) {
    const hcsResult = await runStep(api, "submit_topic_message_tool", "HCS commercial audit", {
      topicId: env.HCS_AUDIT_TOPIC_ID,
      message: JSON.stringify(auditRecordResult.output),
      transactionMemo: `HederaOps ${workflowId.slice(0, 8)}`
    });
    steps.push(hcsResult.step);
  } else {
    steps.push({
      method: "submit_topic_message_tool",
      label: "HCS commercial audit",
      status: "skipped",
      result: "HCS_AUDIT_TOPIC_ID is not configured."
    });
  }

  const usdValue = Number((input.amountHbar * hbarUsd).toFixed(6));

  return {
    workflowId,
    network: env.HEDERA_NETWORK,
    recipientAccountId: input.recipientAccountId,
    amountHbar: input.amountHbar,
    hbarUsd,
    usdValue,
    receiptTokenId: receiptResult.tokenId,
    auditTopicId: env.HCS_AUDIT_TOPIC_ID || "",
    steps,
    summary: `Paid ${input.amountHbar} HBAR (${formatUsd(usdValue)}) to ${input.recipientAccountId}, issued receipt token ${receiptResult.tokenId || "pending"}, and ${env.HCS_AUDIT_TOPIC_ID ? "submitted the HCS audit record" : "prepared the audit record"}.`
  };
}

async function issueReceipt(
  api: HederaApi,
  env: HederaRuntimeEnv,
  input: VendorPaymentRequest,
  steps: WorkflowStep[]
) {
  let tokenId = env.HEDERA_RECEIPT_TOKEN_ID || "";
  let receipt: unknown = null;

  if (tokenId) {
    const mintResult = await runStep(api, "mint_fungible_token_tool", "Mint receipt token", {
      tokenId,
      amount: 1
    });
    steps.push(mintResult.step);
    receipt = mintResult.output;
  } else {
    const createResult = await runStep(api, "create_fungible_token_tool", "Create receipt token", {
      tokenName: "HederaOps Payment Receipt",
      tokenSymbol: "HOPSRCPT",
      initialSupply: 1,
      supplyType: "finite",
      maxSupply: 100000,
      decimals: 0,
      treasuryAccountId: env.HEDERA_ACCOUNT_ID,
      isSupplyKey: true
    });
    steps.push(createResult.step);
    receipt = createResult.output;
    tokenId = extractTokenId(createResult.output);
  }

  if (!tokenId) {
    return {
      tokenId,
      receipt,
      airdrop: "Receipt token ID was not available from create output."
    };
  }

  const airdropResult = await runStep(api, "airdrop_fungible_token_tool", "Issue receipt token", {
    tokenId,
    sourceAccountId: env.HEDERA_ACCOUNT_ID,
    recipients: [
      {
        accountId: input.recipientAccountId,
        amount: 1
      }
    ],
    transactionMemo: `Receipt for ${input.memo}`
  });
  steps.push(airdropResult.step);

  return {
    tokenId,
    receipt,
    airdrop: airdropResult.output
  };
}

async function runStep(api: HederaApi, method: string, label: string, params: unknown) {
  const output = parseToolOutput(await api.run(method, params));
  return {
    output,
    step: {
      method,
      label,
      status: "complete" as const,
      result: output
    }
  };
}

function parseToolOutput(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function extractHbarUsd(output: unknown): number {
  if (output && typeof output === "object") {
    const candidate = output as {
      update?: { formattedPrice?: string; price?: { price?: string; expo?: number } };
    };

    if (candidate.update?.formattedPrice) {
      return Number(candidate.update.formattedPrice);
    }

    const rawPrice = candidate.update?.price?.price;
    const expo = candidate.update?.price?.expo;

    if (rawPrice && typeof expo === "number") {
      return Number(rawPrice) * 10 ** expo;
    }
  }

  throw new Error("Could not read HBAR/USD from Pyth output.");
}

function extractTokenId(output: unknown): string {
  const serialized = typeof output === "string" ? output : JSON.stringify(output);
  return serialized.match(/0\.0\.\d+/)?.[0] || "";
}

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4
  }).format(value);
}
