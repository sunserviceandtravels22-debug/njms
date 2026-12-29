import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth";
import { runExceptionScan } from "@/server/jobs/exceptionScanner";
import { guard } from '@/server/guard';

export const dynamic = "force-dynamic";
export const maxDuration = 120;

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    if (user.role !== "OWNER" && user.role !== "MANAGER") {
      return NextResponse.json({ ok: false, error: "Insufficient role" }, { status: 403 });
    }

    const result = await runExceptionScan();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard('OWN_WORK', handlePOST);
