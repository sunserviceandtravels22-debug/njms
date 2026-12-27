import { NextRequest, NextResponse } from 'next/server';
import { runExceptionScan } from '@/server/jobs/exceptionScanner';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-cron-secret');
  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await runExceptionScan();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    console.error('[ExceptionScan] cron failed:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Scanner failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await runExceptionScan();
    return NextResponse.json({ ok: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
