import { todayInIndia } from '@/domain/dates';
import { db } from '@/server/db';
import { paiseToRupees } from '@/domain/money';

export interface LiveDashboardRates {
  gold24PerGram: number;
  gold22PerGram: number;
  gold18PerGram: number;
  gold14PerGram: number;
  silver999PerGram: number;
  silver925PerGram: number;
  girviBenchmarkGoldPerGram: number;
  girviBenchmarkSilverPerGram: number;
  isBenchmarkMatched100: boolean;
  isToday: boolean;
  rateDate: string | null;
  hasDbRates: boolean;
}

function getUtcTodayDate(): Date {
  const todayStr = todayInIndia();
  return new Date(`${todayStr}T00:00:00.000Z`);
}

/**
 * Resolves the authoritative live Dashboard bullion rates (DailyRate first, RateSnapshot fallback).
 * Returns ₹/gram for 24K Fine Gold, 22K, 18K, 14K, and 999/925 Silver.
 */
export async function getLiveDashboardRates(): Promise<LiveDashboardRates> {
  const todayObj = getUtcTodayDate();

  let dailyRows = await db.dailyRate.findMany({
    where: { date: todayObj },
    orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
  });

  const isToday = dailyRows.length > 0;
  let rateDate: string | null = isToday ? todayObj.toISOString().split('T')[0] : null;

  if (!isToday) {
    const latest = await db.dailyRate.findFirst({
      orderBy: { date: 'desc' },
    });
    if (latest) {
      rateDate = latest.date.toISOString().split('T')[0];
      dailyRows = await db.dailyRate.findMany({
        where: { date: latest.date },
        orderBy: [{ metal: 'asc' }, { purityPpt: 'desc' }],
      });
    }
  }

  const [snapshot, benchmarkSettings] = await Promise.all([
    db.rateSnapshot.findFirst({
      orderBy: { effectiveAt: 'desc' },
    }),
    db.setting.findMany({
      where: {
        key: {
          in: ['girvi.benchmarkGoldPerGram', 'girvi.benchmarkSilverPerGram'],
        },
      },
    }),
  ]);

  const g24Row = dailyRows.find((r) => r.metal === 'GOLD' && r.purityPpt >= 999);
  const g22Row = dailyRows.find((r) => r.metal === 'GOLD' && r.purityPpt === 916);
  const g18Row = dailyRows.find((r) => r.metal === 'GOLD' && r.purityPpt === 750);
  const g14Row = dailyRows.find((r) => r.metal === 'GOLD' && r.purityPpt === 585);
  const s999Row =
    dailyRows.find((r) => r.metal === 'SILVER' && r.purityPpt >= 999) ||
    dailyRows.find((r) => r.metal === 'SILVER');
  const s925Row = dailyRows.find((r) => r.metal === 'SILVER' && r.purityPpt === 925);

  const hasDbRates = dailyRows.length > 0 || snapshot !== null;

  let gold24PerGram = g24Row
    ? paiseToRupees(g24Row.ratePaisePerGram)
    : g22Row
    ? Math.round((paiseToRupees(g22Row.ratePaisePerGram) / 0.916) * 100) / 100
    : snapshot
    ? paiseToRupees(snapshot.gold24Paise)
    : 0; // no rate recorded: never make one up

  // If RateSnapshot is newer than DailyRate fallback, prefer it when today's DailyRate is not set
  if (!isToday && snapshot) {
    const snapDateStr = snapshot.effectiveAt.toISOString().split('T')[0];
    if (!rateDate || snapDateStr >= rateDate) {
      gold24PerGram = paiseToRupees(snapshot.gold24Paise);
      rateDate = snapDateStr;
    }
  }

  const gold22PerGram = g22Row
    ? paiseToRupees(g22Row.ratePaisePerGram)
    : snapshot
    ? paiseToRupees(snapshot.gold22Paise)
    : Math.round(gold24PerGram * 0.916 * 100) / 100;

  const gold18PerGram = g18Row
    ? paiseToRupees(g18Row.ratePaisePerGram)
    : snapshot?.gold18Paise
    ? paiseToRupees(snapshot.gold18Paise)
    : Math.round(gold24PerGram * 0.75 * 100) / 100;

  const gold14PerGram = g14Row
    ? paiseToRupees(g14Row.ratePaisePerGram)
    : snapshot?.gold14Paise
    ? paiseToRupees(snapshot.gold14Paise)
    : Math.round(gold24PerGram * 0.585 * 100) / 100;

  const silver999PerGram = s999Row
    ? paiseToRupees(s999Row.ratePaisePerGram)
    : snapshot
    ? paiseToRupees(snapshot.silver999Paise)
    : 0;

  const silver925PerGram = s925Row
    ? paiseToRupees(s925Row.ratePaisePerGram)
    : snapshot?.silver925Paise
    ? paiseToRupees(snapshot.silver925Paise)
    : Math.round(silver999PerGram * 0.925 * 100) / 100;

  const benchMap = new Map(benchmarkSettings.map((s) => [s.key, Number(s.value || 0)]));
  const customBenchGold = benchMap.get('girvi.benchmarkGoldPerGram') || 0;
  const customBenchSilver = benchMap.get('girvi.benchmarkSilverPerGram') || 0;

  // Defaults to 100% of Live Market Rate unless explicitly customized
  const girviBenchmarkGoldPerGram = customBenchGold > 0 ? customBenchGold : gold24PerGram;
  const girviBenchmarkSilverPerGram = customBenchSilver > 0 ? customBenchSilver : silver999PerGram;
  const isBenchmarkMatched100 = customBenchGold <= 0 && customBenchSilver <= 0;

  return {
    gold24PerGram,
    gold22PerGram,
    gold18PerGram,
    gold14PerGram,
    silver999PerGram,
    silver925PerGram,
    girviBenchmarkGoldPerGram,
    girviBenchmarkSilverPerGram,
    isBenchmarkMatched100,
    isToday,
    rateDate,
    hasDbRates,
  };
}
