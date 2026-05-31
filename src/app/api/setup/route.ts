import { NextResponse } from "next/server";
import { readRuntimeStatus } from "@/lib/hedera/env";
import { allowedToolMethods, visibleToolLabels, writeToolMethods } from "@/lib/hedera/tools";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const status = readRuntimeStatus();

  return NextResponse.json({
    ...status,
    tools: allowedToolMethods.map((name) => ({
      name,
      label: visibleToolLabels[name] || name
    })),
    writeTools: writeToolMethods.map((name) => ({
      name,
      label: visibleToolLabels[name] || name
    })),
    demoPrompt:
      "Check the current HBAR price, then send 1 HBAR to 0.0.123456 as a vendor payment, issue a receipt token, and write the audit record."
  });
}
