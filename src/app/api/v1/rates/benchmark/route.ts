import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/server/auth';
import { writeAuditLog } from '@/server/audit';
import { db } from '@/server/db';
import { Metal } from '@prisma/client';
import { rupeesToPaise, paiseToRupees } from '@/domain/money';
import { createSnapshot } from '@/server/services/rateSnapshot';
import { guard } from '@/server/guard';
import { todayInIndia } from '@/server/services/dayClose';

export const dynamic = 'force-dynamic';

function getUtcTodayDate(): Date {
  const todayStr = todayInIndia();
  return new Date(`${todayStr}T00:00:00.000Z`);
}

async function upsertDailyRate(
  date: Date,
  metal: Metal,
  purityPpt: number,
  ratePaise: bigint,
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
        updatedById: userId,
      },
    });
  }
}

async function handlePOST(req: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const {
      benchmarkPurityPpt = 999, // 999 | 916 | 750
      rateRupeesPer10g,
      silverRupeesPerKg,
      girviBenchmarkGoldPerGram,
      girviBenchmarkSilverPerGram,
      resetGirviBenchmark100 = false,
      notes,
    } = body;

    // Allow updating Girvi Benchmark Rate independently or resetting to 100% live market rate
    if (
      resetGirviBenchmark100 ||
      girviBenchmarkGoldPerGram !== undefined ||
      girviBenchmarkSilverPerGram !== undefined
    ) {
      if (resetGirviBenchmark100) {
        await Promise.all([
          db.setting.upsert({
            where: { key: 'girvi.benchmarkGoldPerGram' },
            update: { value: 0, updatedById: user.id },
            create: { key: 'girvi.benchmarkGoldPerGram', value: 0, updatedById: user.id },
          }),
          db.setting.upsert({
            where: { key: 'girvi.benchmarkSilverPerGram' },
            update: { value: 0, updatedById: user.id },
            create: { key: 'girvi.benchmarkSilverPerGram', value: 0, updatedById: user.id },
          }),
        ]);
      } else {
        if (girviBenchmarkGoldPerGram !== undefined) {
          const val = Math.max(0, Number(girviBenchmarkGoldPerGram) || 0);
          await db.setting.upsert({
            where: { key: 'girvi.benchmarkGoldPerGram' },
            update: { value: val, updatedById: user.id },
            create: { key: 'girvi.benchmarkGoldPerGram', value: val, updatedById: user.id },
          });
        }
        if (girviBenchmarkSilverPerGram !== undefined) {
          const val = Math.max(0, Number(girviBenchmarkSilverPerGram) || 0);
          await db.setting.upsert({
            where: { key: 'girvi.benchmarkSilverPerGram' },
            update: { value: val, updatedById: user.id },
            create: { key: 'girvi.benchmarkSilverPerGram', value: val, updatedById: user.id },
          });
        }
      }

      if (!rateRupeesPer10g && !silverRupeesPerKg) {
        return NextResponse.json({
          ok: true,
          message: resetGirviBenchmark100
            ? 'Girvi Benchmark Rate reset to 100% of Live Market Rate.'
            : 'Girvi Benchmark Rate updated.',
        });
      }
    }

    const rate10g = parseFloat(rateRupeesPer10g);
    const silver1kg = parseFloat(silverRupeesPerKg);

    if (!rate10g || rate10g <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Benchmark gold rate per 10g is required' },
        { status: 400 }
      );
    }

    if (!silver1kg || silver1kg <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Silver rate per 1kg is required' },
        { status: 400 }
      );
    }

    const inputPurity = parseInt(benchmarkPurityPpt, 10);
    const ratePerGram = rate10g / 10;

    // Derive 24K (999/1000) pure fine rate
    let fine24RatePerGram: number;
    if (inputPurity === 750) {
      fine24RatePerGram = ratePerGram / 0.75;
    } else if (inputPurity === 916) {
      fine24RatePerGram = ratePerGram / 0.916;
    } else {
      fine24RatePerGram = ratePerGram;
    }

    // Auto-derive all standard Sarafa purities
    const gold24RupeesPerGram = Math.round(fine24RatePerGram * 100) / 100;
    const gold22RupeesPerGram = Math.round(fine24RatePerGram * 0.916 * 100) / 100;
    const gold18RupeesPerGram = Math.round(fine24RatePerGram * 0.75 * 100) / 100;
    const gold14RupeesPerGram = Math.round(fine24RatePerGram * 0.585 * 100) / 100;
    const goldTouch83RupeesPerGram = Math.round(fine24RatePerGram * 0.83 * 100) / 100;

    const silver999RupeesPerGram = Math.round((silver1kg / 1000) * 100) / 100;
    const silver925RupeesPerGram = Math.round(silver999RupeesPerGram * 0.925 * 100) / 100;

    const today = getUtcTodayDate();

    // Persist all rates to DailyRate table
    await upsertDailyRate(today, 'GOLD', 999, rupeesToPaise(gold24RupeesPerGram), user.id);
    await upsertDailyRate(today, 'GOLD', 916, rupeesToPaise(gold22RupeesPerGram), user.id);
    await upsertDailyRate(today, 'GOLD', 750, rupeesToPaise(gold18RupeesPerGram), user.id);
    await upsertDailyRate(today, 'GOLD', 585, rupeesToPaise(gold14RupeesPerGram), user.id);
    await upsertDailyRate(today, 'SILVER', 999, rupeesToPaise(silver999RupeesPerGram), user.id);
    await upsertDailyRate(today, 'SILVER', 925, rupeesToPaise(silver925RupeesPerGram), user.id);

    // Persist to RateSnapshot
    const snapshot = await createSnapshot(
      {
        gold24Paise: rupeesToPaise(gold24RupeesPerGram),
        gold22Paise: rupeesToPaise(gold22RupeesPerGram),
        gold18Paise: rupeesToPaise(gold18RupeesPerGram),
        gold14Paise: rupeesToPaise(gold14RupeesPerGram),
        silver999Paise: rupeesToPaise(silver999RupeesPerGram),
        silver925Paise: rupeesToPaise(silver925RupeesPerGram),
        source: 'MANUAL',
        note: notes || `Benchmark ${inputPurity} ppt @ ₹${rate10g}/10g`,
      },
      user.id
    );

    await writeAuditLog({
      userId: user.id,
      action: 'SET_BENCHMARK_RATES',
      entity: 'RateSnapshot',
      entityId: snapshot.id,
      after: {
        benchmarkPurityPpt: inputPurity,
        rateRupeesPer10g: rate10g,
        silverRupeesPerKg: silver1kg,
        derived: {
          gold24: gold24RupeesPerGram,
          gold22: gold22RupeesPerGram,
          gold18: gold18RupeesPerGram,
          gold14: gold14RupeesPerGram,
          goldTouch83: goldTouch83RupeesPerGram,
          silver999: silver999RupeesPerGram,
          silver925: silver925RupeesPerGram,
        },
      },
    });

    return NextResponse.json({
      ok: true,
      data: {
        snapshotId: snapshot.id,
        benchmark: {
          purityPpt: inputPurity,
          rate10g,
        },
        derivedRates: {
          gold24PerGram: gold24RupeesPerGram,
          gold24Per10g: Math.round(gold24RupeesPerGram * 10),
          gold22PerGram: gold22RupeesPerGram,
          gold22Per10g: Math.round(gold22RupeesPerGram * 10),
          gold18PerGram: gold18RupeesPerGram,
          gold18Per10g: Math.round(gold18RupeesPerGram * 10),
          gold14PerGram: gold14RupeesPerGram,
          gold14Per10g: Math.round(gold14RupeesPerGram * 10),
          goldTouch83PerGram: goldTouch83RupeesPerGram,
          goldTouch83Per10g: Math.round(goldTouch83RupeesPerGram * 10),
          silver999PerGram: silver999RupeesPerGram,
          silver999PerKg: Math.round(silver999RupeesPerGram * 1000),
          silver925PerGram: silver925RupeesPerGram,
          silver925PerKg: Math.round(silver925RupeesPerGram * 1000),
        },
      },
    });
  } catch (error: any) {
    console.error('Benchmark rate error:', error);
    return NextResponse.json(
      { ok: false, error: error.message || 'Failed to set benchmark rates' },
      { status: 500 }
    );
  }
}

export const POST = guard('EDIT_RATES_SETTINGS', handlePOST);
