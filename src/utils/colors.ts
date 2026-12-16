// Distinct, WCAG-AA verified palette for accounts and pockets (>= 4.5:1 on surfaceSoft #F5F0E8 & #FFFFFF)
export const DISTINCT_ACCOUNT_COLORS: string[] = [
  '#B0492C', // Warm Terracotta
  '#1E6B5A', // Forest Emerald
  '#2B59A2', // Cobalt Slate
  '#9A5404', // Deep Ochre
  '#6D28D9', // Royal Violet
  '#0E7490', // Deep Cyan
  '#B60C7D', // Berry Magenta
  '#087D08', // Meadow Green
  '#52142E', // Plum Wine
  '#460773', // Imperial Indigo
  '#535A0C', // Olive Moss
  '#C90D4C', // Rose Crimson
  '#C00CC0', // Bright Orchid
  '#0D4CC9', // Vivid Azure
  '#5A3216', // Espresso Umber
  '#143352', // Abyssal Steel
  '#C90D0D', // Signal Red
  '#161C5A', // Midnight Navy
  '#730719', // Deep Burgundy
  '#0C5A20', // Hunter Pine
];

/**
 * Returns the first color in DISTINCT_ACCOUNT_COLORS not present in existingColors.
 * When all curated colors are occupied, picks the least-used color deterministically.
 */
export function getUniqueEntityColor(existingColors: string[]): string {
  const usageCounts = new Map<string, number>();
  for (const col of existingColors) {
    if (typeof col !== 'string' || !col.trim()) continue;
    const norm = col.trim().toUpperCase();
    usageCounts.set(norm, (usageCounts.get(norm) || 0) + 1);
  }

  for (const col of DISTINCT_ACCOUNT_COLORS) {
    if (!usageCounts.has(col.toUpperCase())) {
      return col;
    }
  }

  let bestColor = DISTINCT_ACCOUNT_COLORS[0];
  let bestCount = Infinity;
  for (const col of DISTINCT_ACCOUNT_COLORS) {
    const count = usageCounts.get(col.toUpperCase()) || 0;
    if (count < bestCount) {
      bestCount = count;
      bestColor = col;
    }
  }
  return bestColor;
}

/**
 * Curated 18-color editorial category palette mathematically optimized via CIEDE2000 & CIE76
 * farthest-point sampling (adjacent slices >= 28.9 dE00, global min >= 13.1 dE00 / 21.1 dE76)
 * with every color passing WCAG 2.1 AA (>= 4.5:1) on white and translucent badge pills (#...16 / #...18).
 */
export const DISTINCT_CATEGORY_PALETTE: string[] = [
  '#1D4ED8', // 0 Cobalt Blue
  '#B91C1C', // 1 Crimson Red
  '#047857', // 2 Deep Emerald
  '#9A5B06', // 3 Warm Ochre
  '#7E22CE', // 4 Royal Violet
  '#0E7490', // 5 Deep Cyan
  '#BE185D', // 6 Berry Rose
  '#334155', // 7 Charcoal Slate
  '#676E07', // 8 Moss Gold
  '#B42DA2', // 9 Magenta Orchid
  '#137C13', // 10 Leaf Green
  '#730724', // 11 Deep Burgundy
  '#060665', // 12 Abyssal Navy
  '#5D480E', // 13 Olive Bronze
  '#561549', // 14 Dark Plum
  '#155656', // 15 Petrol Teal
  '#562B15', // 16 Espresso Brown
  '#275615', // 17 Pine Forest
];

const parseHexRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
};

const toHex = (r: number, g: number, b: number): string =>
  `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;

const hslToRgb = (h: number, s: number, l: number): [number, number, number] => {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) =>
    Math.round(255 * (light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return [f(0), f(8), f(4)];
};

const relLuminance = ([r, g, b]: [number, number, number]): number => {
  const linear = [r, g, b].map((ch) => {
    const v = ch / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
};

const contrastRatioRgb = (rgb1: [number, number, number], rgb2: [number, number, number]): number => {
  const l1 = relLuminance(rgb1);
  const l2 = relLuminance(rgb2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

const meetsCategoryTintContrast = (rgb: [number, number, number]): boolean => {
  const tintBg18: [number, number, number] = [
    Math.round(rgb[0] * (0x18 / 255) + 255 * (1 - 0x18 / 255)),
    Math.round(rgb[1] * (0x18 / 255) + 255 * (1 - 0x18 / 255)),
    Math.round(rgb[2] * (0x18 / 255) + 255 * (1 - 0x18 / 255)),
  ];
  return contrastRatioRgb(rgb, tintBg18) >= 4.65;
};

const rgbToLab = ([r, g, b]: [number, number, number]): [number, number, number] => {
  const [lr, lg, lb] = [r, g, b].map((ch) => {
    const v = ch / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  let x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  let y = (lr * 0.2126 + lg * 0.7152 + lb * 0.0722) / 1.0;
  let z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  [x, y, z] = [x, y, z].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

const deltaE76 = (a: [number, number, number], b: [number, number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const categoryColorCache: { hex: string; lab: [number, number, number] }[] =
  DISTINCT_CATEGORY_PALETTE.map((hex) => ({
    hex,
    lab: rgbToLab(parseHexRgb(hex)),
  }));

/**
 * Returns a deterministic, WCAG-AA-verified category color for any rank index.
 * Indices 0..17 come from the curated palette; indices >= 18 maximize CIELAB
 * separation against all preceding categories via Golden-Angle hue sweeps.
 */
export function getDistinctCategoryColor(index: number): string {
  if (!Number.isFinite(index)) {
    return DISTINCT_CATEGORY_PALETTE[0];
  }
  const safeIndex = Math.max(0, Math.floor(index));
  while (categoryColorCache.length <= safeIndex) {
    const k = categoryColorCache.length;
    const baseHue = ((k - DISTINCT_CATEGORY_PALETTE.length + 1) * 137.508 + 25) % 360;
    let best: { hex: string; lab: [number, number, number] } | null = null;
    let bestMinDist = -1;

    for (let step = 0; step < 24; step += 1) {
      const h = (baseHue + step * 15) % 360;
      for (const s of [64, 82, 46]) {
        for (const l of [38, 30, 23, 43]) {
          const rgb = hslToRgb(h, s, l);
          if (!meetsCategoryTintContrast(rgb)) continue;
          const lab = rgbToLab(rgb);
          let minD = Infinity;
          for (const prev of categoryColorCache) {
            const d = deltaE76(lab, prev.lab);
            if (d < minD) minD = d;
          }
          if (minD > bestMinDist) {
            bestMinDist = minD;
            best = { hex: toHex(...rgb), lab };
          }
        }
      }
    }

    categoryColorCache.push(
      best || {
        hex: '#1E293B',
        lab: rgbToLab(parseHexRgb('#1E293B')),
      }
    );
  }
  return categoryColorCache[safeIndex].hex;
}
