export type CardSkinId =
  | 'bca_paspor_blue'
  | 'bca_paspor_gold'
  | 'bca_paspor_platinum'
  | 'blu_debit'
  | 'jago_visa_purple'
  | 'jago_visa_yellow'
  | 'krom_visa'
  | 'mandiri_bank'
  | 'bni_bank'
  | 'bri_bank'
  | 'mandiri_emoney'
  | 'bca_flazz_gen2'
  | 'bni_tapcash'
  | 'pegadaian_emas'
  | 'ewallet_gopay'
  | 'ewallet_ovo'
  | 'ewallet_dana'
  | 'ewallet_shopeepay'
  | 'cash_leather'
  | 'generic_bank'
  | 'generic_credit'
  | 'generic_ewallet'
  | 'generic_emoney'
  | 'generic_investment';

export type CardFinish = 'gloss' | 'matte' | 'metallic' | 'leather' | 'pass' | 'transit';
export type CardScheme =
  | 'mastercard'
  | 'visa'
  | 'gpn'
  | 'flazz'
  | 'emoney'
  | 'tapcash'
  | 'emas'
  | 'ewallet'
  | 'cash'
  | 'none';

export interface CardSkinConfig {
  id: CardSkinId;
  label: string;
  brandWordmark: string;
  issuerTag: string;
  group: 'bank' | 'emoney' | 'investment' | 'ewallet' | 'cash' | 'other';
  finish: CardFinish;
  scheme: CardScheme;
  /** Primary diagonal/vertical gradient [start, mid, end] */
  gradient: [string, string, string];
  /** Accent wave/stripe/foil color */
  accentColor: string;
  accentSecondary?: string;
  /** Primary & secondary text colors tested for >= 4.5:1 readability */
  primaryText: string;
  secondaryText: string;
  isDarkBackground: boolean;
  /** Subtle top peek divider line so stacked cards always separate cleanly */
  borderColor: string;
  /** True for numberless/front-minimal cards like bluDebit */
  minimalFront?: boolean;
}

export const CARD_SKIN_REGISTRY: Record<CardSkinId, CardSkinConfig> = {
  bca_paspor_blue: {
    id: 'bca_paspor_blue',
    label: 'BCA Paspor Blue',
    brandWordmark: 'BCA',
    issuerTag: 'Paspor Debit',
    group: 'bank',
    finish: 'gloss',
    scheme: 'mastercard',
    gradient: ['#0066B3', '#00529B', '#003870'],
    accentColor: '#38BDF8',
    accentSecondary: '#0284C7',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  bca_paspor_gold: {
    id: 'bca_paspor_gold',
    label: 'BCA Paspor Gold',
    brandWordmark: 'BCA',
    issuerTag: 'Paspor Gold',
    group: 'bank',
    finish: 'metallic',
    scheme: 'mastercard',
    gradient: ['#E7C878', '#CFA846', '#C29936'],
    accentColor: '#FEF3C7',
    accentSecondary: '#A16207',
    primaryText: '#1C1404',
    secondaryText: '#2E2208',
    isDarkBackground: false,
    borderColor: 'rgba(28,20,4,0.16)',
  },
  bca_paspor_platinum: {
    id: 'bca_paspor_platinum',
    label: 'BCA Paspor Platinum',
    brandWordmark: 'BCA',
    issuerTag: 'Paspor Platinum',
    group: 'bank',
    finish: 'metallic',
    scheme: 'mastercard',
    gradient: ['#262A34', '#161920', '#0B0D11'],
    accentColor: '#94A3B8',
    accentSecondary: '#475569',
    primaryText: '#F8FAFC',
    secondaryText: 'rgba(248,250,252,0.75)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  blu_debit: {
    id: 'blu_debit',
    label: 'bluDebit Card',
    brandWordmark: 'blu',
    issuerTag: 'by BCA Digital',
    group: 'bank',
    finish: 'matte',
    scheme: 'mastercard',
    gradient: ['#00669E', '#005B8F', '#004B78'],
    accentColor: '#38BDF8',
    accentSecondary: '#0EA5E9',
    primaryText: '#FFFFFF',
    secondaryText: '#F0F9FF',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.26)',
    minimalFront: true,
  },
  jago_visa_purple: {
    id: 'jago_visa_purple',
    label: 'Bank Jago (Purple)',
    brandWordmark: 'Jago',
    issuerTag: 'Visa Debit',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#6D28D9', '#5B21B6', '#43168F'],
    accentColor: '#FACC15',
    accentSecondary: '#A855F7',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  jago_visa_yellow: {
    id: 'jago_visa_yellow',
    label: 'Bank Jago (Yellow)',
    brandWordmark: 'Jago',
    issuerTag: 'Digital Visa',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#FDE047', '#FACC15', '#EAB308'],
    accentColor: '#7C3AED',
    accentSecondary: '#FEF08A',
    primaryText: '#18181B',
    secondaryText: '#27272A',
    isDarkBackground: false,
    borderColor: 'rgba(24,24,27,0.14)',
    minimalFront: true,
  },
  krom_visa: {
    id: 'krom_visa',
    label: 'Krom Bank',
    brandWordmark: 'Krom',
    issuerTag: 'Visa Debit',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#7E22CE', '#6B21A8', '#4C1D95'],
    accentColor: '#E879F9',
    accentSecondary: '#9333EA',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.20)',
  },
  mandiri_bank: {
    id: 'mandiri_bank',
    label: 'Bank Mandiri',
    brandWordmark: 'mandiri',
    issuerTag: 'Debit Card',
    group: 'bank',
    finish: 'gloss',
    scheme: 'visa',
    gradient: ['#003D79', '#002D5C', '#001E42'],
    accentColor: '#FFB81C',
    accentSecondary: '#0EA5E9',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  bni_bank: {
    id: 'bni_bank',
    label: 'Bank BNI',
    brandWordmark: 'BNI',
    issuerTag: 'Debit Card',
    group: 'bank',
    finish: 'gloss',
    scheme: 'mastercard',
    gradient: ['#005E6A', '#004B54', '#00363D'],
    accentColor: '#F15A22',
    accentSecondary: '#14B8A6',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  bri_bank: {
    id: 'bri_bank',
    label: 'Bank BRI',
    brandWordmark: 'BRI',
    issuerTag: 'BritAma Debit',
    group: 'bank',
    finish: 'gloss',
    scheme: 'mastercard',
    gradient: ['#00529C', '#003E78', '#002C59'],
    accentColor: '#F58220',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  mandiri_emoney: {
    id: 'mandiri_emoney',
    label: 'Mandiri e-Money',
    brandWordmark: 'e-money',
    issuerTag: 'mandiri',
    group: 'emoney',
    finish: 'transit',
    scheme: 'emoney',
    gradient: ['#003E7E', '#002B5B', '#001D40'],
    accentColor: '#FFB81C',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  bca_flazz_gen2: {
    id: 'bca_flazz_gen2',
    label: 'BCA Flazz Gen 2',
    brandWordmark: 'Flazz',
    issuerTag: 'BCA',
    group: 'emoney',
    finish: 'transit',
    scheme: 'flazz',
    gradient: ['#154C99', '#0B5C78', '#0D5E57'],
    accentColor: '#F59E0B',
    accentSecondary: '#EF4444',
    primaryText: '#FFFFFF',
    secondaryText: '#F8FAFC',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.25)',
    minimalFront: true,
  },
  bni_tapcash: {
    id: 'bni_tapcash',
    label: 'BNI TapCash',
    brandWordmark: 'TapCash',
    issuerTag: 'BNI',
    group: 'emoney',
    finish: 'transit',
    scheme: 'tapcash',
    gradient: ['#006875', '#004E59', '#003840'],
    accentColor: '#F15A22',
    accentSecondary: '#FBBF24',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.84)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  pegadaian_emas: {
    id: 'pegadaian_emas',
    label: 'Pegadaian Tabungan Emas',
    brandWordmark: 'Pegadaian',
    issuerTag: 'Kartu Emas',
    group: 'investment',
    finish: 'metallic',
    scheme: 'emas',
    gradient: ['#006838', '#004D29', '#1E3A2A'],
    accentColor: '#E5B94C',
    accentSecondary: '#FDE68A',
    primaryText: '#FEF9EC',
    secondaryText: 'rgba(254,249,236,0.80)',
    isDarkBackground: true,
    borderColor: 'rgba(229,185,76,0.40)',
  },
  ewallet_gopay: {
    id: 'ewallet_gopay',
    label: 'GoPay',
    brandWordmark: 'gopay',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#006B8F', '#005F80', '#004E6B'],
    accentColor: '#22D3EE',
    accentSecondary: '#10B981',
    primaryText: '#FFFFFF',
    secondaryText: '#ECFEFF',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.26)',
    minimalFront: true,
  },
  ewallet_ovo: {
    id: 'ewallet_ovo',
    label: 'OVO',
    brandWordmark: 'OVO',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#5B3EB0', '#4C3494', '#372372'],
    accentColor: '#A78BFA',
    accentSecondary: '#7C3AED',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.84)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  ewallet_dana: {
    id: 'ewallet_dana',
    label: 'DANA',
    brandWordmark: 'DANA',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#0965B5', '#0758A1', '#054785'],
    accentColor: '#38BDF8',
    accentSecondary: '#60A5FA',
    primaryText: '#FFFFFF',
    secondaryText: '#EFF6FF',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.24)',
    minimalFront: true,
  },
  ewallet_shopeepay: {
    id: 'ewallet_shopeepay',
    label: 'ShopeePay',
    brandWordmark: 'ShopeePay',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#BD3217', '#A82A12', '#8C210D'],
    accentColor: '#FB923C',
    accentSecondary: '#FDBA74',
    primaryText: '#FFFFFF',
    secondaryText: '#FFF7ED',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.24)',
    minimalFront: true,
  },
  cash_leather: {
    id: 'cash_leather',
    label: 'Leather Cash Wallet',
    brandWordmark: 'CASH',
    issuerTag: 'Physical Wallet',
    group: 'cash',
    finish: 'leather',
    scheme: 'cash',
    gradient: ['#4D3024', '#382219', '#25150F'],
    accentColor: '#C89F74',
    accentSecondary: '#D4AF37',
    primaryText: '#F8F1E7',
    secondaryText: '#D6BDA2',
    isDarkBackground: true,
    borderColor: 'rgba(200,159,116,0.34)',
    minimalFront: true,
  },
  generic_bank: {
    id: 'generic_bank',
    label: 'Classic Bank Card',
    brandWordmark: 'BANK',
    issuerTag: 'Debit Account',
    group: 'other',
    finish: 'metallic',
    scheme: 'mastercard',
    gradient: ['#334155', '#1E293B', '#0F172A'],
    accentColor: '#94A3B8',
    accentSecondary: '#475569',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.78)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  generic_credit: {
    id: 'generic_credit',
    label: 'Credit Card',
    brandWordmark: 'CREDIT',
    issuerTag: 'Credit Line',
    group: 'other',
    finish: 'metallic',
    scheme: 'visa',
    gradient: ['#27272A', '#18181B', '#09090B'],
    accentColor: '#D4AF37',
    accentSecondary: '#52525B',
    primaryText: '#FAFAFA',
    secondaryText: 'rgba(250,250,250,0.76)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  generic_ewallet: {
    id: 'generic_ewallet',
    label: 'Digital Wallet Pass',
    brandWordmark: 'E-WALLET',
    issuerTag: 'Digital Wallet',
    group: 'other',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#0F766E', '#115E59', '#134E4A'],
    accentColor: '#5EEAD4',
    accentSecondary: '#14B8A6',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  generic_emoney: {
    id: 'generic_emoney',
    label: 'Prepaid E-Money',
    brandWordmark: 'E-MONEY',
    issuerTag: 'Contactless',
    group: 'other',
    finish: 'transit',
    scheme: 'emoney',
    gradient: ['#0369A1', '#075985', '#0C4A6E'],
    accentColor: '#38BDF8',
    accentSecondary: '#0EA5E9',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  generic_investment: {
    id: 'generic_investment',
    label: 'Investment Vault',
    brandWordmark: 'PORTFOLIO',
    issuerTag: 'Investment',
    group: 'other',
    finish: 'metallic',
    scheme: 'emas',
    gradient: ['#14532D', '#0F3F22', '#092B17'],
    accentColor: '#D4AF37',
    accentSecondary: '#34D399',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(212,175,55,0.32)',
  },
};

export function resolveCardSkin(wallet: {
  name?: string;
  type?: string;
  cardSkin?: string;
}): CardSkinConfig {
  const explicit = (wallet.cardSkin || '').trim() as CardSkinId;
  if (explicit && CARD_SKIN_REGISTRY[explicit]) {
    return CARD_SKIN_REGISTRY[explicit];
  }

  const nameLower = (wallet.name || '').toLowerCase();
  const typeLower = (wallet.type || '').trim().toLowerCase();

  // 1. E-Money Transit Cards (check before bank names so "Mandiri e-Money" / "BCA Flazz" match accurately)
  if (/\bflazz\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bca_flazz_gen2;
  if (/\btap\s*cash\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bni_tapcash;
  if (
    /\bmandiri\b.*\be-?money\b|\bindomaret\s*card\b|\be-?toll\b|\betoll\b/.test(
      nameLower
    )
  ) {
    return CARD_SKIN_REGISTRY.mandiri_emoney;
  }

  // 2. Specific Digital Banks
  if (/\bblu\b|^blu(?:account|debit|saving|valas)|bca\s*digital|bludebit/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.blu_debit;
  }
  if (/\bjago\b/.test(nameLower)) {
    return /yellow|kuning|digital|pocket/.test(nameLower)
      ? CARD_SKIN_REGISTRY.jago_visa_yellow
      : CARD_SKIN_REGISTRY.jago_visa_purple;
  }
  if (/\bkrom\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.krom_visa;
  }

  // 3. Investments (strict word boundary on emas so "Kemas"/"Cemas" do not match)
  if (/\bpegadaian\b|\btabungan\s*emas\b|\bemas\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.pegadaian_emas;
  }

  // 4. Traditional Banks (check before DANA so "BCA Dana Darurat" / "Mandiri Dana Pensiun" match their bank)
  if (/\bbca\b|\bpaspor\b/.test(nameLower)) {
    if (/platinum|black|prioritas|solitaire/.test(nameLower)) {
      return CARD_SKIN_REGISTRY.bca_paspor_platinum;
    }
    if (/gold/.test(nameLower)) {
      return CARD_SKIN_REGISTRY.bca_paspor_gold;
    }
    return CARD_SKIN_REGISTRY.bca_paspor_blue;
  }
  if (/\bmandiri\b|\blivin\b/.test(nameLower)) return CARD_SKIN_REGISTRY.mandiri_bank;
  if (/\bbni\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bni_bank;
  if (/\bbri\b|\bbritama\b|\bsimpedes\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bri_bank;

  // 5. E-Wallets (avoid stealing Indonesian phrases like "Dana Darurat" / "Dana Pensiun")
  if (/\bgopay\b|\bgo-?pay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_gopay;
  if (/\bovo\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_ovo;
  if (/shopee\s*pay|\bspay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_shopeepay;
  if (
    /\bdana\b/.test(nameLower) &&
    !/\bdana\s+(darurat|pensiun|cadangan|sosial|talangan|kesehatan|pendidikan|operasional|usaha)\b/.test(
      nameLower
    ) &&
    typeLower !== 'investment' &&
    typeLower !== 'cash'
  ) {
    return CARD_SKIN_REGISTRY.ewallet_dana;
  }

  // 6. Type Fallbacks
  if (typeLower === 'cash') return CARD_SKIN_REGISTRY.cash_leather;
  if (typeLower === 'e-money' || typeLower === 'emoney') {
    return CARD_SKIN_REGISTRY.generic_emoney;
  }
  if (typeLower === 'e-wallet' || typeLower === 'ewallet') {
    return CARD_SKIN_REGISTRY.generic_ewallet;
  }
  if (typeLower === 'investment') return CARD_SKIN_REGISTRY.generic_investment;
  if (typeLower === 'credit card' || typeLower === 'creditcard' || typeLower === 'credit') {
    return CARD_SKIN_REGISTRY.generic_credit;
  }

  return CARD_SKIN_REGISTRY.generic_bank;
}

export const PICKER_CARD_SKINS: CardSkinConfig[] = [
  CARD_SKIN_REGISTRY.bca_paspor_blue,
  CARD_SKIN_REGISTRY.bca_paspor_gold,
  CARD_SKIN_REGISTRY.bca_paspor_platinum,
  CARD_SKIN_REGISTRY.blu_debit,
  CARD_SKIN_REGISTRY.jago_visa_purple,
  CARD_SKIN_REGISTRY.jago_visa_yellow,
  CARD_SKIN_REGISTRY.krom_visa,
  CARD_SKIN_REGISTRY.mandiri_bank,
  CARD_SKIN_REGISTRY.bni_bank,
  CARD_SKIN_REGISTRY.bri_bank,
  CARD_SKIN_REGISTRY.mandiri_emoney,
  CARD_SKIN_REGISTRY.bca_flazz_gen2,
  CARD_SKIN_REGISTRY.bni_tapcash,
  CARD_SKIN_REGISTRY.pegadaian_emas,
  CARD_SKIN_REGISTRY.ewallet_gopay,
  CARD_SKIN_REGISTRY.ewallet_ovo,
  CARD_SKIN_REGISTRY.ewallet_dana,
  CARD_SKIN_REGISTRY.ewallet_shopeepay,
  CARD_SKIN_REGISTRY.cash_leather,
  CARD_SKIN_REGISTRY.generic_bank,
  CARD_SKIN_REGISTRY.generic_credit,
  CARD_SKIN_REGISTRY.generic_ewallet,
  CARD_SKIN_REGISTRY.generic_emoney,
  CARD_SKIN_REGISTRY.generic_investment,
];

export interface WalletStackLayout {
  containerHeight: number;
  offsets: number[];
  scales: number[];
  actionBarTop: number | null;
}

/**
 * Pure geometry solver for an Apple Wallet overlapping deck.
 * - Background cards reveal `peekHeight` (default 58pt) at the top.
 * - Front-most card sits at the bottom of the deck fully revealed.
 * - Pulling a background card into focus slides subsequent cards down cleanly
 *   with a dedicated 52pt gap for the contextual detail/collapse bar.
 */
export function computeWalletStackLayout(params: {
  count: number;
  cardHeight: number;
  peekHeight?: number;
  focusedIndex: number | null;
  actionGap?: number;
}): WalletStackLayout {
  const {
    count,
    cardHeight,
    peekHeight = 58,
    focusedIndex,
    actionGap = 52,
  } = params;

  if (count <= 0) {
    return { containerHeight: 0, offsets: [], scales: [], actionBarTop: null };
  }
  if (count === 1) {
    return { containerHeight: cardHeight, offsets: [0], scales: [1], actionBarTop: null };
  }

  const validFocused =
    focusedIndex !== null && focusedIndex >= 0 && focusedIndex < count - 1
      ? focusedIndex
      : null;
  const focusExtra = validFocused !== null ? Math.max(0, cardHeight - peekHeight + actionGap) : 0;

  const offsets: number[] = [];
  const scales: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const baseOffset = i * peekHeight;
    const isAfterFocus = validFocused !== null && i > validFocused;
    offsets.push(baseOffset + (isAfterFocus ? focusExtra : 0));

    if (validFocused !== null && i === validFocused) {
      scales.push(1);
    } else {
      const distFromFront = count - 1 - i;
      scales.push(Math.max(0.94, 1 - distFromFront * 0.012));
    }
  }

  const lastOffset = offsets[count - 1] ?? 0;
  const actionBarTop = validFocused !== null ? offsets[validFocused] + cardHeight + 10 : null;

  return {
    containerHeight: lastOffset + cardHeight,
    offsets,
    scales,
    actionBarTop,
  };
}
