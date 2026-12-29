import { todayInIndia } from '@/domain/dates';
import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { createSnapshot } from '@/server/services/rateSnapshot';
import { getLiveDashboardRates } from '@/server/services/dailyRates';
import { guard } from '@/server/guard';

export const dynamic = 'force-dynamic';

function getUtcTodayDate(): Date {
  const todayStr = todayInIndia();
  return new Date(`${todayStr}T00:00:00.000Z`);
}

async function saveDailyRate(
  date: Date,
  metal: Metal,
  purityPpt: number,
  ratePaise: bigint,
  sellRatePaise: bigint | null,
  userId: string
) {
  const existing = await db.dailyRate.findFirst({
    where: { date, metal, purityPpt },
  });

  if (existing) {
    return await db.dailyRate.update({
      where: { id: existing.id },
      data: {
        ratePaisePerGram: ratePaise,
        sellRatePaisePerGram: sellRatePaise,
        updatedById: userId,
      },
    });
  } else {
    return await db.dailyRate.create({
      data: {
        date,
        metal,
        purityPpt,
        ratePaisePerGram: ratePaise,
        sellRatePaisePerGram: sellRatePaise,
        updatedById: userId,
      },
    });
  }
}

export async function GET(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const todayObj = getUtcTodayDate();

    let rates = await db.dailyRate.findMany({
      where: { date: todayObj },
      orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
    });

    const isToday = rates.length > 0;

    // Fallback to most recent rates if today's are not entered yet
    if (!isToday) {
      const latest = await db.dailyRate.findFirst({
        orderBy: { date: 'desc' },
      });
      if (latest) {
        rates = await db.dailyRate.findMany({
          where: { date: latest.date },
          orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
        });
      }
    }

    const formatted = rates.map((r) => ({
      id: r.id,
      date: r.date.toISOString().split('T')[0],
      metal: r.metal,
      purityPpt: r.purityPpt,
      purityLabel: r.purityPpt >= 999 ? '24K Fine' : r.purityPpt === 916 ? '22K (916)' : `${r.purityPpt} ppt`,
      rateRupeesPerGram: paiseToRupees(r.ratePaisePerGram), // Displayed in ₹/g
      sellRateRupeesPerGram: r.sellRatePaisePerGram ? paiseToRupees(r.sellRatePaisePerGram) : null,
      isToday,
    }));

    const summary = await getLiveDashboardRates();

    return NextResponse.json({ ok: true, data: formatted, isToday, summary });
  } catch (error: any) {
    console.error('Fetch daily rates error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to fetch daily rates' }, { status: 500 });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const todayObj = getUtcTodayDate();

    // Support combined update payload: { rates: [...] }
    if (body.rates && Array.isArray(body.rates)) {
      for (const item of body.rates) {
        const val = parseFloat(item.rateRupeesPerGram);
        if (val && val > 0) {
          const paiseVal = rupeesToPaise(val);
          const sellVal = item.sellRateRupeesPerGram ? rupeesToPaise(parseFloat(item.sellRateRupeesPerGram)) : null;
          await saveDailyRate(
            todayObj,
            item.metal as Metal,
            parseInt(item.purityPpt, 10),
            paiseVal,
            sellVal,
            user.id
          );
        }
      }
    } else {
      // Single rate update
      const { metal = 'GOLD', purityPpt = 916, rateRupeesPerGram, sellRateRupeesPerGram } = body;
      const rateVal = parseFloat(rateRupeesPerGram);
      if (!rateVal || rateVal <= 0) {
        return NextResponse.json({ ok: false, error: 'Rate in Rupees per Gram (₹/g) is required' }, { status: 400 });
      }

      const ratePaisePerGram = rupeesToPaise(rateVal);
      const sellRatePaisePerGram = sellRateRupeesPerGram ? rupeesToPaise(parseFloat(sellRateRupeesPerGram)) : null;

      await saveDailyRate(
        todayObj,
        metal as Metal,
        parseInt(purityPpt, 10),
        ratePaisePerGram,
        sellRatePaisePerGram,
        user.id
      );

      // If 24K was updated and no 22K exists for today, also auto-update 22K (916) proportionally
      if (metal === 'GOLD' && (parseInt(purityPpt, 10) === 1000 || parseInt(purityPpt, 10) === 999)) {
        const rate22Paise = BigInt(Math.round(Number(ratePaisePerGram) * 0.916));
        await saveDailyRate(todayObj, 'GOLD', 916, rate22Paise, null, user.id);
      }
    }

    // Now synchronize derived purities & RateSnapshot so all modules stay in sync
    try {
      const allDaily = await db.dailyRate.findMany({
        where: { date: todayObj },
      });
      const g24 = allDaily.find((r) => r.metal === 'GOLD' && r.purityPpt >= 999)?.ratePaisePerGram;
      const g22 = allDaily.find((r) => r.metal === 'GOLD' && r.purityPpt === 916)?.ratePaisePerGram;
      const g18 = allDaily.find((r) => r.metal === 'GOLD' && r.purityPpt === 750)?.ratePaisePerGram;
      const g14 = allDaily.find((r) => r.metal === 'GOLD' && r.purityPpt === 585)?.ratePaisePerGram;
      const sil = allDaily.find((r) => r.metal === 'SILVER' && r.purityPpt >= 999)?.ratePaisePerGram
        ?? allDaily.find((r) => r.metal === 'SILVER')?.ratePaisePerGram;
      const sil925 = allDaily.find((r) => r.metal === 'SILVER' && r.purityPpt === 925)?.ratePaisePerGram;

      // Purities the person did not type follow the 24K and silver rates they did
      const typed = (metal: string, purity: number) =>
        Array.isArray(body.rates) && body.rates.some((r: any) => r.metal === metal && Number(r.purityPpt) === purity);
      const share = (base: bigint, part: number) => BigInt(Math.round(Number(base) * part));
      const gold = async (purity: number, part: number, current: bigint | undefined) => {
        if (!g24) return current;
        if (typed('GOLD', purity) && current) return current;
        const rate = share(g24, part);
        await saveDailyRate(todayObj, 'GOLD', purity, rate, null, user.id);
        return rate;
      };
      const rate22 = await gold(916, 0.916, g22);
      const rate18 = await gold(750, 0.75, g18);
      const rate14 = await gold(585, 0.585, g14);
      let rate925 = sil925;
      if (sil && !(typed('SILVER', 925) && sil925)) {
        rate925 = share(sil, 0.925);
        await saveDailyRate(todayObj, 'SILVER', 925, rate925, null, user.id);
      }

      if (g24 && sil) {
        await createSnapshot(
          {
            gold24Paise: g24,
            gold22Paise: rate22!,
            gold18Paise: rate18!,
            gold14Paise: rate14!,
            silver999Paise: sil,
            silver925Paise: rate925!,
            source: 'MANUAL',
            note: 'Updated via Rates Management',
          },
          user.id
        );
      }
    } catch (snapErr) {
      console.warn('Could not create RateSnapshot after DailyRate update:', snapErr);
    }

    await writeAuditLog({
      userId: user.id,
      action: 'UPDATE_DAILY_RATE',
      entity: 'DailyRate',
      entityId: todayObj.toISOString(),
      after: body,
    });

    return NextResponse.json({
      ok: true,
      message: 'Rates successfully saved to database',
    });
  } catch (error: any) {
    console.error('Update daily rate error:', error);
    return NextResponse.json({ ok: false, error: error.message || 'Failed to update daily rate' }, { status: 500 });
  }
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST);
