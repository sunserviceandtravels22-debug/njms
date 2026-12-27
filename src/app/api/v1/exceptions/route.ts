import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/server/auth";
import { db } from "@/server/db";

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
