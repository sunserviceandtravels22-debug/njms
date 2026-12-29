import { todayInIndia } from '@/domain/dates';
import { NextResponse } from 'next/server';
import { runInvariantCheck } from '@/server/jobs/invariantCheck';
import { db } from '@/server/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const summary = await runInvariantCheck();

    // If any P0 invariant failed, register an ExceptionRecord
    const p0Failures = summary.results.filter((r) => !r.passed && r.severity === 'P0');
    if (p0Failures.length > 0 && (db as any).exceptionRecord) {
      const today = todayInIndia();
      for (const fail of p0Failures) {
        await (db as any).exceptionRecord.upsert({
          where: {
            exceptionNo: `INV-FAIL-${fail.code}-${today}`,
          },
          update: {
            details: fail.details,
            updatedAt: new Date(),
          },
          create: {
            exceptionNo: `INV-FAIL-${fail.code}-${today}`,
            shopId: 'main',
            exceptionType: `INVARIANT_BREACH_${fail.code}`,
            severity: 'P0',
            entityType: 'SYSTEM_INVARIANT',
            entityId: fail.code,
            nextAction: `Resolve invariant violation: ${fail.name}`,
            slaDeadline: new Date(Date.now() + 4 * 60 * 60 * 1000), // 4-hour SLA
            status: 'OPEN',
          },
        }).catch(() => null);
      }
    }

    return NextResponse.json({
      ok: true,
      summary,
    });
  } catch (error: any) {
    console.error('Invariant Check Cron Error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to run invariant checks' },
      { status: 500 }
    );
  }
}
