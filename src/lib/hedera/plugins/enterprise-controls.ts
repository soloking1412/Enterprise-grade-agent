import type { Client } from "@hiero-ledger/sdk";
import type { Context, Plugin, Tool } from "@hashgraph/hedera-agent-kit";
import { z } from "zod";

export const ENTERPRISE_VALIDATE_PAYMENT_TOOL = "enterprise_validate_payment_tool";
export const ENTERPRISE_BUILD_AUDIT_RECORD_TOOL = "enterprise_build_audit_record_tool";

const paymentValidationSchema = z.object({
  recipientAccountId: z.string().regex(/^0\.0\.\d+$/),
  amountHbar: z.number().positive(),
  hbarUsd: z.number().positive(),
  memo: z.string().min(1).max(100),
  approvedByUser: z.boolean(),
  maxHbarPerPayment: z.number().positive().default(50)
});

const auditRecordSchema = z.object({
  workflowId: z.string().min(8),
  network: z.string().min(3),
  operatorAccountId: z.string().regex(/^0\.0\.\d+$/),
  recipientAccountId: z.string().regex(/^0\.0\.\d+$/),
  amountHbar: z.number().positive(),
  hbarUsd: z.number().positive(),
  memo: z.string().min(1).max(100),
  approvalId: z.string().min(8),
  transferResult: z.unknown(),
  receiptResult: z.unknown().optional(),
  receiptAirdropResult: z.unknown().optional()
});

export const enterpriseControlsPlugin: Plugin = {
  name: "hederaops-enterprise-controls",
  version: "0.1.0",
  description: "Enterprise payment controls and audit payload generation for HederaOps.",
  tools: () => [validatePaymentTool, buildAuditRecordTool]
};

const validatePaymentTool: Tool = {
  method: ENTERPRISE_VALIDATE_PAYMENT_TOOL,
  name: "Validate Enterprise Payment",
  description:
    "Validates an enterprise payment request against approval, recipient, amount, and commercial memo controls before value moves.",
  parameters: paymentValidationSchema,
  execute: async (_client: Client, _context: Context, params: z.infer<typeof paymentValidationSchema>) => {
    const usdValue = Number((params.amountHbar * params.hbarUsd).toFixed(6));
    const reasons: string[] = [];

    if (!params.approvedByUser) {
      reasons.push("User approval is required.");
    }

    if (params.amountHbar > params.maxHbarPerPayment) {
      reasons.push(`Amount exceeds ${params.maxHbarPerPayment} HBAR single-payment limit.`);
    }

    if (!/vendor|invoice|service|payment|receipt/i.test(params.memo)) {
      reasons.push("Memo must identify a commercial purpose.");
    }

    return {
      approved: reasons.length === 0,
      approvalId: `HOPS-${Date.now().toString(36).toUpperCase()}`,
      usdValue,
      policy: {
        maxHbarPerPayment: params.maxHbarPerPayment,
        maxRecipients: 3,
        requiresCommercialMemo: true,
        requiresExplicitApproval: true
      },
      reasons
    };
  }
};

const buildAuditRecordTool: Tool = {
  method: ENTERPRISE_BUILD_AUDIT_RECORD_TOOL,
  name: "Build Commercial Audit Record",
  description:
    "Creates a compact JSON audit payload for a completed enterprise payment workflow before it is submitted to HCS.",
  parameters: auditRecordSchema,
  execute: async (_client: Client, _context: Context, params: z.infer<typeof auditRecordSchema>) => {
    return {
      schema: "hederaops.payment.v1",
      workflowId: params.workflowId,
      network: params.network,
      operatorAccountId: params.operatorAccountId,
      recipientAccountId: params.recipientAccountId,
      amountHbar: params.amountHbar,
      hbarUsd: params.hbarUsd,
      usdValue: Number((params.amountHbar * params.hbarUsd).toFixed(6)),
      memo: params.memo,
      approvalId: params.approvalId,
      tools: [
        "enterprise_validate_payment_tool",
        "pyth_get_latest_price",
        "transfer_hbar_tool",
        "create_fungible_token_tool|mint_fungible_token_tool",
        "airdrop_fungible_token_tool",
        "submit_topic_message_tool"
      ],
      results: {
        transfer: params.transferResult,
        receipt: params.receiptResult ?? null,
        receiptAirdrop: params.receiptAirdropResult ?? null
      },
      createdAt: new Date().toISOString()
    };
  }
};
