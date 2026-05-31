import { NextResponse } from "next/server";
import { z } from "zod";
import { RuntimeEnvError } from "@/lib/hedera/env";
import { runTreasuryAgent } from "@/lib/hedera/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const chatRequestSchema = z.object({
  message: z.string().min(2).max(4000)
});

export async function POST(request: Request) {
  const parsed = chatRequestSchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Send a message between 2 and 4000 characters."
      },
      { status: 400 }
    );
  }

  try {
    const result = await runTreasuryAgent(parsed.data.message);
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
        error: error instanceof Error ? error.message : "The agent request failed."
      },
      { status: 500 }
    );
  }
}
