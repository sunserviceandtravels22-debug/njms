// Sprint 5: Compliance Close Cron
// POST /api/cron/compliance-close
// Runs nightly; generates list of transactions needing PAN and FIU-pending reports.

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/server/db';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  // Verify cron secret
  const authHeader = req.headers.get('x-cron-secret');
  if (authHeader !== (process.env.CRON_SECRET ?? 'njms-cron-secret')) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const today = new Date(todayInIndia());

    const results: {
      missingPanCount: number;
      pendingFiuCount: number;
      errors: string[];
    } = {
      missingPanCount: 0,
      pendingFiuCount: 0,
      errors: [],
    };

    // 1. Find today's cash transactions above PAN threshold (₹2,00,000) without PAN collected
    try {
      const client = db as any;
      if (client.complianceCheckLog) {
        const unverified = await client.complianceCheckLog.count({
          where: {
            result: 'COLLECT',
            panCollected: null,
            checkedAt: { gte: today },
          },
        });
        results.missingPanCount = unverified;
      }
    } catch {
      results.errors.push('ComplianceCheckLog query failed');
    }

    // 2. Find ReportableTxn not submitted to FIU
    try {
      const client = db as any;
      if (client.reportableTxn) {
        const pending = await client.reportableTxn.count({
          where: {
            reportedToFIU: false,
            createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
          },
        });
        results.pendingFiuCount = pending;
      }
    } catch {
      results.errors.push('ReportableTxn query failed');
    }

    // 3. If issues found, create exception
    if (results.missingPanCount > 0 || results.pendingFiuCount > 0) {
      const client = db as any;
      if (client.exceptionRecord) {
        const now = new Date();
        const slaDeadline = new Date(now.getTime() + 24 * 60 * 60 * 1000);

        await client.exceptionRecord.upsert({
          where: { exceptionNo: `COMP-CLOSE-${today.toISOString().slice(0, 10)}` },
          update: {
            description: `Compliance Close: ${results.missingPanCount} txns missing PAN, ${results.pendingFiuCount} pending FIU submission.`,
            status: 'OPEN',
            slaDeadline,
          },
          create: {
            exceptionNo: `COMP-CLOSE-${today.toISOString().slice(0, 10)}`,
            detectedAt: now,
            severity: 'P1',
            kind: 'COMPLIANCE_CLOSE_PENDING',
            entityType: 'ComplianceClose',
            entityId: today.toISOString().slice(0, 10),
            description: `Compliance Close: ${results.missingPanCount} txns missing PAN, ${results.pendingFiuCount} pending FIU submission.`,
            slaDeadline,
            status: 'OPEN',
            impactPaise: BigInt(0),
          },
        }).catch(() => null);
      }
    }

    return NextResponse.json({
      ok: true,
      message: 'Compliance close scan complete',
      data: results,
    });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Compliance close failed' }, { status: 500 });
  }
}
