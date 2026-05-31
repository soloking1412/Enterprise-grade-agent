import { NextResponse } from "next/server";
import { RuntimeEnvError } from "@/lib/hedera/env";
import { executeVendorPaymentWorkflow, vendorPaymentSchema } from "@/lib/hedera/workflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const parsed = vendorPaymentSchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Enter a valid recipient, amount up to 50 HBAR, commercial memo, and approval."
      },
      { status: 400 }
    );
  }

  try {
    const result = await executeVendorPaymentWorkflow(parsed.data);
    return NextResponse.json({
      ok: true,
      ...result
    });
  } catch (error) {
    if (error instanceof RuntimeEnvError) {
      return NextResponse.json(
        {
          ok: false,
          error: "Runtime environment is not ready.",
          missing: error.issues
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "The guided workflow failed."
      },
      { status: 500 }
    );
  }
}
