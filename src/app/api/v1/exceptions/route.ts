import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth";
import { db } from "@/server/db";
import { guard } from "@/server/guard";
import { writeLog } from "@/server/services/activityLog";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") ?? "OPEN";
    const severity = searchParams.get("severity");

    const rows = await (db as any).exceptionRecord.findMany({
      where: {
        ...(status !== "ALL" ? { status } : {}),
        ...(severity ? { severity } : {}),
      },
      orderBy: [{ severity: "asc" }, { slaDeadline: "asc" }],
      take: 200,
    });

    return NextResponse.json({ ok: true, data: rows });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    if (user.role !== "OWNER" && user.role !== "MANAGER") {
      return NextResponse.json({ ok: false, error: "Only the owner or a manager can close these" }, { status: 403 });
    }
    const { id, reason } = await req.json();
    if (!id || !String(reason || "").trim()) return NextResponse.json({ ok: false, error: "Say why it is being closed" }, { status: 400 });

    await db.$transaction(async (tx) => {
      const row = await tx.exceptionRecord.update({
        where: { id },
        data: { status: "CLOSED", closedAt: new Date(), closedEntityTerminalState: "CLOSED_BY_HAND", extensionReason: String(reason).trim().slice(0, 255) },
      });
      await writeLog({ tx, userId: user.id, module: "SYSTEM", entityType: "EXCEPTION", entityId: id, action: "STUCK_WORK_CLOSED", reasonText: String(reason).trim(), after: { type: row.exceptionType } });
    });
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export const POST = guard("OWN_WORK", handlePOST);
