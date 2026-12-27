// Implements: Gap 6 — Universal Jewellery Taxonomy & Dynamic Autocomplete Engine
// Pre-seeded with authentic Indian Sarafa ornaments (Bilingual English + Hindi)
// Dynamically learns new names entered by staff and syncs across all modules.

import { db } from '@/server/db';
import { Metal } from '@prisma/client';

export interface PreseedTaxonomyItem {
  name: string;
  nameHi: string;
  metal: Metal;
  defaultPurityPpt: number;
  hsnCode: string;
}

export const PRESEEDED_TAXONOMY: PreseedTaxonomyItem[] = [
  // Gold Ornaments
  { name: 'Gold Bangle / Kangan', nameHi: 'कंगन / चूड़ी', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Patla / Broad Bangle', nameHi: 'पाटला / कड़ा', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Ring / Angoothi', nameHi: 'अंगूठी', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Chain / Mala', nameHi: 'चेन / माला', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Mangalsutra / Tanmaniya', nameHi: 'मंगलसूत्र / तन्मनिया', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Necklace / Haar', nameHi: 'हार / चोकर', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Rani Haar / Bridal Necklace', nameHi: 'रानी हार', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Choker Necklace', nameHi: 'चोकर', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Earring / Jhumka / Tops', nameHi: 'झुमका / टॉप्स / कुंडल', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Sui Dhaga / Drop Earrings', nameHi: 'सुई धागा', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Nosepin / Nath', nameHi: 'नथ / नोज पिन / लौंग', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Maang Tikka / Borla', nameHi: 'मांग टीका / बोरला', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Matha Patti', nameHi: 'माथा पट्टी', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Kamarbandh / Tagdi', nameHi: 'कमरबंद / तगड़ी', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Bajuband / Armlet', nameHi: 'बाजूबंद', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Hathphool / Hand Chain', nameHi: 'हथफूल', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Pendant / Locket', nameHi: 'पेंडेंट / लॉकेट', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Gold Coin / Ginni (99.9%)', nameHi: 'सोने का सिक्का / गिन्नी', metal: Metal.GOLD, defaultPurityPpt: 999, hsnCode: '7108' },
  { name: 'Gold Lagdi / Bullion Bar', nameHi: 'लगड़ी / पासा', metal: Metal.GOLD, defaultPurityPpt: 999, hsnCode: '7108' },
  { name: 'Gold Scrap / Melt Raw', nameHi: 'पुराना सोना स्क्रैप', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Rajputi Aad 22K', nameHi: 'राजपूती आड़', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Kundan Meena Pendant Set', nameHi: 'कुंदन मीना सेट', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },
  { name: 'Temple Antique Jewellery', nameHi: 'टेम्पल एंटीक आभूषण', metal: Metal.GOLD, defaultPurityPpt: 916, hsnCode: '7113' },

  // Silver Ornaments
  { name: 'Silver Payal / Chhaliya / Anklet', nameHi: 'पायल / छलिया / पाजेब', metal: Metal.SILVER, defaultPurityPpt: 800, hsnCode: '7113' },
  { name: 'Silver Bichhiya / Toe Ring', nameHi: 'बिछिया / चुटकी', metal: Metal.SILVER, defaultPurityPpt: 800, hsnCode: '7113' },
  { name: 'Silver Kada / Bracelet', nameHi: 'चांदी का कड़ा', metal: Metal.SILVER, defaultPurityPpt: 925, hsnCode: '7113' },
  { name: 'Silver Utensil / Bartan / Thali Set', nameHi: 'चांदी के बर्तन / थाली', metal: Metal.SILVER, defaultPurityPpt: 925, hsnCode: '7114' },
  { name: 'Silver Coin / Sikka / Laxmi Ganesh', nameHi: 'चांदी का सिक्का / लक्ष्मी गणेश', metal: Metal.SILVER, defaultPurityPpt: 999, hsnCode: '7118' },
  { name: 'Silver Idol / Murti / Pooja Article', nameHi: 'चांदी की मूर्ति / पूजा पात्र', metal: Metal.SILVER, defaultPurityPpt: 925, hsnCode: '7114' },
  { name: 'Silver Chain / Hasli', nameHi: 'चांदी की चेन / हसली', metal: Metal.SILVER, defaultPurityPpt: 925, hsnCode: '7113' },
  { name: 'Silver Kamardhani / Belt', nameHi: 'चांदी की करधनी', metal: Metal.SILVER, defaultPurityPpt: 800, hsnCode: '7113' },
  { name: 'Silver Bar / Chorsa / Lagdi', nameHi: 'चांदी की सिल्ल / चोरसा', metal: Metal.SILVER, defaultPurityPpt: 999, hsnCode: '7118' },
  { name: 'Silver Scrap / Old Payal Melt', nameHi: 'पुराणी चांदी स्क्रैप', metal: Metal.SILVER, defaultPurityPpt: 700, hsnCode: '7113' },
];

/**
 * Returns dynamic list of jewellery category suggestions matching metal & query.
 */
export async function getTaxonomySuggestions(params: {
  metal?: Metal;
  query?: string;
  shopId?: string;
  limit?: number;
}) {
  const shopId = params.shopId || 'main';
  const limit = params.limit || 30;

  // 1. Fetch DB entries
  const where: any = { shopId };
  if (params.metal) where.metal = params.metal;
  if (params.query && params.query.trim().length > 0) {
    where.OR = [
      { name: { contains: params.query.trim() } },
      { nameHi: { contains: params.query.trim() } },
    ];
  }

  let dbItems = await db.jewelleryTaxonomy.findMany({
    where,
    orderBy: { usageCount: 'desc' },
    take: limit,
  });

  // 2. If DB is empty, auto-seed defaults from PRESEEDED_TAXONOMY
  if (dbItems.length === 0 && (!params.query || params.query.trim().length === 0)) {
    try {
      await Promise.all(
        PRESEEDED_TAXONOMY.map((p) =>
          db.jewelleryTaxonomy.upsert({
            where: {
              shopId_metal_name: {
                shopId,
                metal: p.metal,
                name: p.name,
              },
            },
            create: {
              shopId,
              metal: p.metal,
              name: p.name,
              nameHi: p.nameHi,
              defaultPurityPpt: p.defaultPurityPpt,
              hsnCode: p.hsnCode,
              usageCount: 1,
              isCustom: false,
            },
            update: {},
          })
        )
      );

      dbItems = await db.jewelleryTaxonomy.findMany({
        where: params.metal ? { shopId, metal: params.metal } : { shopId },
        orderBy: { usageCount: 'desc' },
        take: limit,
      });
    } catch (e) {
      console.warn('Auto-seed taxonomy notice:', e);
    }
  }

  return dbItems;
}

/**
 * Records usage of a jewellery name. If it's a new custom name, persists it for all modules.
 */
export async function recordTaxonomyUsage(params: {
  metal: Metal;
  name: string;
  nameHi?: string;
  defaultPurityPpt?: number;
  hsnCode?: string;
  shopId?: string;
}) {
  const shopId = params.shopId || 'main';
  const name = params.name.trim();
  if (!name) return null;

  return db.jewelleryTaxonomy.upsert({
    where: {
      shopId_metal_name: {
        shopId,
        metal: params.metal,
        name,
      },
    },
    update: {
      usageCount: { increment: 1 },
      ...(params.defaultPurityPpt ? { defaultPurityPpt: params.defaultPurityPpt } : {}),
      ...(params.nameHi ? { nameHi: params.nameHi } : {}),
    },
    create: {
      shopId,
      metal: params.metal,
      name,
      nameHi: params.nameHi || null,
      defaultPurityPpt: params.defaultPurityPpt ?? (params.metal === Metal.GOLD ? 916 : 800),
      hsnCode: params.hsnCode || '7113',
      usageCount: 1,
      isCustom: true,
    },
  });
}
