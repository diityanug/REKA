export type CardSkinId =
  | 'bca_paspor_blue'
  | 'bca_paspor_gold'
  | 'bca_paspor_platinum'
  | 'blu_debit'
  | 'seabank_id'
  | 'neobank_bnc'
  | 'jago_visa_purple'
  | 'jago_visa_yellow'
  | 'krom_visa'
  | 'jenius_smbc'
  | 'superbank_id'
  | 'bank_saqu'
  | 'allo_bank'
  | 'hibank_id'
  | 'line_bank'
  | 'aladin_syariah'
  | 'mandiri_bank'
  | 'bni_bank'
  | 'bri_bank'
  | 'bsi_bank'
  | 'cimb_niaga'
  | 'ocbc_nyala'
  | 'permata_bank'
  | 'danamon_bank'
  | 'btn_bank'
  | 'maybank_id'
  | 'bank_mega'
  | 'uob_tmrw'
  | 'dbs_digibank'
  | 'mandiri_emoney'
  | 'bca_flazz_gen2'
  | 'bni_tapcash'
  | 'bri_brizzi'
  | 'dki_jakcard'
  | 'jaklingko_card'
  | 'kmt_commuter'
  | 'pegadaian_emas'
  | 'ewallet_gopay'
  | 'ewallet_ovo'
  | 'ewallet_dana'
  | 'ewallet_shopeepay'
  | 'ewallet_linkaja'
  | 'ewallet_astrapay'
  | 'ewallet_isaku'
  | 'ewallet_motionpay'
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
  | 'brizzi'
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
    secondaryText: '#EFF6FF',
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
  seabank_id: {
    id: 'seabank_id',
    label: 'SeaBank',
    brandWordmark: 'SeaBank',
    issuerTag: 'Digital Savings',
    group: 'bank',
    finish: 'pass',
    scheme: 'none',
    gradient: ['#A52B0B', '#922308', '#751A05'],
    accentColor: '#FB923C',
    accentSecondary: '#F97316',
    primaryText: '#FFFFFF',
    secondaryText: '#FFF7ED',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.24)',
    minimalFront: true,
  },
  neobank_bnc: {
    id: 'neobank_bnc',
    label: 'neobank (BNC)',
    brandWordmark: 'neobank',
    issuerTag: 'Bank Neo Commerce',
    group: 'bank',
    finish: 'pass',
    scheme: 'none',
    gradient: ['#FDE047', '#FACC15', '#EAB308'],
    accentColor: '#EA580C',
    accentSecondary: '#0F172A',
    primaryText: '#18181B',
    secondaryText: '#27272A',
    isDarkBackground: false,
    borderColor: 'rgba(24,24,27,0.16)',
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
  jenius_smbc: {
    id: 'jenius_smbc',
    label: 'Jenius (SMBC)',
    brandWordmark: 'Jenius',
    issuerTag: 'm-Card Visa',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#F8FAFC', '#EEF2F7', '#E2E8F0'],
    accentColor: '#0284C7',
    accentSecondary: '#F97316',
    primaryText: '#0F172A',
    secondaryText: '#334155',
    isDarkBackground: false,
    borderColor: 'rgba(15,23,42,0.14)',
  },
  superbank_id: {
    id: 'superbank_id',
    label: 'Superbank',
    brandWordmark: 'Superbank',
    issuerTag: 'Digital Bank',
    group: 'bank',
    finish: 'pass',
    scheme: 'none',
    gradient: ['#046246', '#064E3B', '#043D2E'],
    accentColor: '#34D399',
    accentSecondary: '#84CC16',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.88)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  bank_saqu: {
    id: 'bank_saqu',
    label: 'Bank Saqu',
    brandWordmark: 'Bank Saqu',
    issuerTag: 'Debit GPN',
    group: 'bank',
    finish: 'matte',
    scheme: 'gpn',
    gradient: ['#FFFFFF', '#F1F5F9', '#E2E8F0'],
    accentColor: '#059669',
    accentSecondary: '#0284C7',
    primaryText: '#0F172A',
    secondaryText: '#334155',
    isDarkBackground: false,
    borderColor: 'rgba(15,23,42,0.14)',
  },
  allo_bank: {
    id: 'allo_bank',
    label: 'Allo Bank',
    brandWordmark: 'Allo Bank',
    issuerTag: 'Virtual Visa',
    group: 'bank',
    finish: 'pass',
    scheme: 'visa',
    gradient: ['#9D174D', '#831843', '#6B1035'],
    accentColor: '#F43F5E',
    accentSecondary: '#FB7185',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  hibank_id: {
    id: 'hibank_id',
    label: 'hibank',
    brandWordmark: 'hibank',
    issuerTag: 'BNI Group',
    group: 'bank',
    finish: 'matte',
    scheme: 'gpn',
    gradient: ['#1E3A8A', '#172554', '#0F172A'],
    accentColor: '#06B6D4',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  line_bank: {
    id: 'line_bank',
    label: 'LINE Bank',
    brandWordmark: 'LINE Bank',
    issuerTag: 'by Hana Bank',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#04684B', '#05573F', '#044432'],
    accentColor: '#34D399',
    accentSecondary: '#FBBF24',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.88)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  aladin_syariah: {
    id: 'aladin_syariah',
    label: 'Bank Aladin Syariah',
    brandWordmark: 'Aladin',
    issuerTag: 'Syariah Digital',
    group: 'bank',
    finish: 'pass',
    scheme: 'gpn',
    gradient: ['#025D91', '#07527C', '#0C4A6E'],
    accentColor: '#38BDF8',
    accentSecondary: '#7DD3FC',
    primaryText: '#FFFFFF',
    secondaryText: '#F0F9FF',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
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
  bsi_bank: {
    id: 'bsi_bank',
    label: 'BSI (Bank Syariah)',
    brandWordmark: 'BSI',
    issuerTag: 'Debit Syariah',
    group: 'bank',
    finish: 'gloss',
    scheme: 'visa',
    gradient: ['#005F5C', '#004B48', '#003634'],
    accentColor: '#F59E0B',
    accentSecondary: '#FB923C',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.88)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  cimb_niaga: {
    id: 'cimb_niaga',
    label: 'CIMB Niaga',
    brandWordmark: 'CIMB Niaga',
    issuerTag: 'OCTO Debit',
    group: 'bank',
    finish: 'gloss',
    scheme: 'mastercard',
    gradient: ['#991B1B', '#7F1D1D', '#5B0E0E'],
    accentColor: '#EF4444',
    accentSecondary: '#F87171',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  ocbc_nyala: {
    id: 'ocbc_nyala',
    label: 'OCBC Nyala',
    brandWordmark: 'OCBC',
    issuerTag: 'Nyala Global',
    group: 'bank',
    finish: 'gloss',
    scheme: 'visa',
    gradient: ['#9F1239', '#881337', '#5E0C24'],
    accentColor: '#E11D48',
    accentSecondary: '#FDA4AF',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  permata_bank: {
    id: 'permata_bank',
    label: 'PermataBank',
    brandWordmark: 'Permata',
    issuerTag: 'PermataDebit+',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#0F294A', '#133158', '#0A1C33'],
    accentColor: '#22C55E',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  danamon_bank: {
    id: 'danamon_bank',
    label: 'Bank Danamon',
    brandWordmark: 'Danamon',
    issuerTag: 'Debit Mastercard',
    group: 'bank',
    finish: 'gloss',
    scheme: 'mastercard',
    gradient: ['#0F3D75', '#0B2E59', '#071F3D'],
    accentColor: '#F97316',
    accentSecondary: '#FB923C',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  btn_bank: {
    id: 'btn_bank',
    label: 'Bank BTN',
    brandWordmark: 'BTN',
    issuerTag: 'Debit BTN',
    group: 'bank',
    finish: 'gloss',
    scheme: 'visa',
    gradient: ['#003B73', '#002C57', '#001E3D'],
    accentColor: '#EF4444',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  maybank_id: {
    id: 'maybank_id',
    label: 'Maybank',
    brandWordmark: 'Maybank',
    issuerTag: 'U / Debit Card',
    group: 'bank',
    finish: 'metallic',
    scheme: 'mastercard',
    gradient: ['#27272A', '#18181B', '#09090B'],
    accentColor: '#FACC15',
    accentSecondary: '#EAB308',
    primaryText: '#FAFAFA',
    secondaryText: 'rgba(250,250,250,0.82)',
    isDarkBackground: true,
    borderColor: 'rgba(250,204,21,0.32)',
  },
  bank_mega: {
    id: 'bank_mega',
    label: 'Bank Mega',
    brandWordmark: 'Bank Mega',
    issuerTag: 'Mega Debit',
    group: 'bank',
    finish: 'gloss',
    scheme: 'visa',
    gradient: ['#374151', '#1F2937', '#111827'],
    accentColor: '#F97316',
    accentSecondary: '#FACC15',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.84)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.20)',
  },
  uob_tmrw: {
    id: 'uob_tmrw',
    label: 'UOB / TMRW',
    brandWordmark: 'UOB',
    issuerTag: 'Debit / TMRW',
    group: 'bank',
    finish: 'metallic',
    scheme: 'visa',
    gradient: ['#0B2559', '#081C45', '#05122E'],
    accentColor: '#EF4444',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  dbs_digibank: {
    id: 'dbs_digibank',
    label: 'digibank by DBS',
    brandWordmark: 'digibank',
    issuerTag: 'DBS Visa',
    group: 'bank',
    finish: 'matte',
    scheme: 'visa',
    gradient: ['#1F2024', '#141518', '#0A0B0D'],
    accentColor: '#DC2626',
    accentSecondary: '#F87171',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.84)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.18)',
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
    secondaryText: '#F0FDFA',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  bri_brizzi: {
    id: 'bri_brizzi',
    label: 'BRI BRIZZI',
    brandWordmark: 'BRIZZI',
    issuerTag: 'BRI',
    group: 'emoney',
    finish: 'transit',
    scheme: 'brizzi',
    gradient: ['#004687', '#003566', '#002447'],
    accentColor: '#F58220',
    accentSecondary: '#38BDF8',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  dki_jakcard: {
    id: 'dki_jakcard',
    label: 'Bank DKI JakCard',
    brandWordmark: 'JakCard',
    issuerTag: 'Bank DKI',
    group: 'emoney',
    finish: 'transit',
    scheme: 'emoney',
    gradient: ['#0F3D75', '#0B2D59', '#081E3D'],
    accentColor: '#EF4444',
    accentSecondary: '#FBBF24',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  jaklingko_card: {
    id: 'jaklingko_card',
    label: 'JakLingko Card',
    brandWordmark: 'JakLingko',
    issuerTag: 'Transit Pass',
    group: 'emoney',
    finish: 'transit',
    scheme: 'emoney',
    gradient: ['#1F242D', '#151921', '#0B0E14'],
    accentColor: '#0EA5E9',
    accentSecondary: '#F97316',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  kmt_commuter: {
    id: 'kmt_commuter',
    label: 'KMT (KAI Commuter)',
    brandWordmark: 'KMT',
    issuerTag: 'KAI Commuter',
    group: 'emoney',
    finish: 'transit',
    scheme: 'emoney',
    gradient: ['#262322', '#1C1917', '#0C0A09'],
    accentColor: '#DC2626',
    accentSecondary: '#F59E0B',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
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
    secondaryText: '#FEF3C7',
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
  ewallet_linkaja: {
    id: 'ewallet_linkaja',
    label: 'LinkAja',
    brandWordmark: 'LinkAja',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#B91C1C', '#991B1B', '#7F1D1D'],
    accentColor: '#FCA5A5',
    accentSecondary: '#F87171',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  ewallet_astrapay: {
    id: 'ewallet_astrapay',
    label: 'AstraPay',
    brandWordmark: 'AstraPay',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#025D91', '#025280', '#0C4A6E'],
    accentColor: '#38BDF8',
    accentSecondary: '#22D3EE',
    primaryText: '#FFFFFF',
    secondaryText: '#F0F9FF',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  ewallet_isaku: {
    id: 'ewallet_isaku',
    label: 'i.saku',
    brandWordmark: 'i.saku',
    issuerTag: 'Indomaret Pass',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#1E40AF', '#1E3A8A', '#172554'],
    accentColor: '#EF4444',
    accentSecondary: '#FACC15',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
    minimalFront: true,
  },
  ewallet_motionpay: {
    id: 'ewallet_motionpay',
    label: 'MotionPay',
    brandWordmark: 'MotionPay',
    issuerTag: 'E-Wallet',
    group: 'ewallet',
    finish: 'pass',
    scheme: 'ewallet',
    gradient: ['#1D4ED8', '#1E40AF', '#172554'],
    accentColor: '#EF4444',
    accentSecondary: '#60A5FA',
    primaryText: '#FFFFFF',
    secondaryText: 'rgba(255,255,255,0.86)',
    isDarkBackground: true,
    borderColor: 'rgba(255,255,255,0.22)',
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
    gradient: ['#0D6962', '#115E59', '#134E4A'],
    accentColor: '#5EEAD4',
    accentSecondary: '#14B8A6',
    primaryText: '#FFFFFF',
    secondaryText: '#F0FDFA',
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
    secondaryText: '#F0F9FF',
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

export function resolveCardSkin(wallet?: {
  name?: string;
  type?: string;
  cardSkin?: string;
}): CardSkinConfig {
  if (!wallet) {
    return CARD_SKIN_REGISTRY.generic_bank;
  }

  const explicit = (wallet.cardSkin || '').trim() as CardSkinId;
  if (explicit && CARD_SKIN_REGISTRY[explicit]) {
    return CARD_SKIN_REGISTRY[explicit];
  }

  const nameLower = (wallet.name || '').toLowerCase();
  const typeLower = (wallet.type || '').trim().toLowerCase();

  // 1. E-Money Transit Cards (check before bank names so "Mandiri e-Money" / "BCA Flazz" / "BRI BRIZZI" match accurately)
  if (/\bflazz\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bca_flazz_gen2;
  if (/\btap\s*cash\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bni_tapcash;
  if (/\bbrizzi\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bri_brizzi;
  if (/\bjak\s*card\b|\bbank\s*dki\b.*\bcard\b/.test(nameLower)) return CARD_SKIN_REGISTRY.dki_jakcard;
  if (/\bjak\s*lingko\b/.test(nameLower)) return CARD_SKIN_REGISTRY.jaklingko_card;
  if (/\bkmt\b|\bkartu\s*multi\s*trip\b|\bcommuter\b|\bkrl\b/.test(nameLower) && (typeLower === 'e-money' || typeLower === 'emoney' || !typeLower || /\bkmt\b|\bkartu\s*multi\s*trip\b/.test(nameLower))) {
    return CARD_SKIN_REGISTRY.kmt_commuter;
  }
  if (
    /\bmandiri\b.*\be-?money\b|\bindomaret\s*card\b|\be-?toll\b|\betoll\b/.test(
      nameLower
    )
  ) {
    return CARD_SKIN_REGISTRY.mandiri_emoney;
  }

  // 2. Credit Cards (check before debit bank skins so "BCA Credit Card" renders as Credit Line, not Paspor Debit)
  if (typeLower === 'credit card' || typeLower === 'creditcard' || typeLower === 'credit') {
    return CARD_SKIN_REGISTRY.generic_credit;
  }

  // 3. Specific Digital Banks
  if (/\bsea\s*bank\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.seabank_id;
  }
  if (/\bneo\s*bank\b|\bbnc\b|neo\s*commerce|tabungan\s*neo/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.neobank_bnc;
  }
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
  if (/\bjenius\b|\bm-?card\b|\bbtpn\b|\bsmbc\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.jenius_smbc;
  }
  if (/\bsuper\s*bank\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.superbank_id;
  }
  if (/\bsaqu\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.bank_saqu;
  }
  if (/\ballo\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.allo_bank;
  }
  if (/\bhi\s*bank\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.hibank_id;
  }
  if (/\bline\s*bank\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.line_bank;
  }
  if (/\baladin\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.aladin_syariah;
  }

  // 4. Investments (strict word boundary on emas so "Kemas"/"Cemas" do not match)
  if (/\bpegadaian\b|\btabungan\s*emas\b|\bemas\b/.test(nameLower)) {
    return CARD_SKIN_REGISTRY.pegadaian_emas;
  }

  // 5. Traditional & Syariah Banks (check before DANA so "BCA Dana Darurat" / "Mandiri Dana Pensiun" match their bank)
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
  if (/\bbsi\b|syariah\s*indonesia|\bbyond\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bsi_bank;
  if (/\bbni\b|\bwondr\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bni_bank;
  if (/\bbri\b|\bbritama\b|\bsimpedes\b|\bbrimo\b/.test(nameLower)) return CARD_SKIN_REGISTRY.bri_bank;
  if (/\bcimb\b|\bniaga\b|\bocto\b/.test(nameLower)) return CARD_SKIN_REGISTRY.cimb_niaga;
  if (/\bocbc\b|\bnyala\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ocbc_nyala;
  if (/\bpermata\b|\bpermatame\b/.test(nameLower)) return CARD_SKIN_REGISTRY.permata_bank;
  if (/\bdanamon\b|\bd-?bank\b/.test(nameLower)) return CARD_SKIN_REGISTRY.danamon_bank;
  if (/\bbtn\b/.test(nameLower)) return CARD_SKIN_REGISTRY.btn_bank;
  if (/\bmaybank\b/.test(nameLower)) return CARD_SKIN_REGISTRY.maybank_id;
  if (/\bbank\s*mega\b|\bmega\s*(debit|syariah|saving|tabungan|first)\b/.test(nameLower) || (typeLower === 'bank' && /\bmega\b/.test(nameLower))) {
    return CARD_SKIN_REGISTRY.bank_mega;
  }
  if (/\buob\b|\btmrw\b/.test(nameLower)) return CARD_SKIN_REGISTRY.uob_tmrw;
  if (/\bdbs\b|\bdigibank\b/.test(nameLower)) return CARD_SKIN_REGISTRY.dbs_digibank;

  // 6. E-Wallets (avoid stealing Indonesian phrases like "Dana Darurat" / "Dana Pensiun")
  if (/\bgopay\b|\bgo-?pay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_gopay;
  if (/\bovo\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_ovo;
  if (/shopee\s*pay|\bspay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_shopeepay;
  if (/\blink\s*aja\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_linkaja;
  if (/\bastra\s*pay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_astrapay;
  if (/\bi\.?saku\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_isaku;
  if (/\bmotion\s*pay\b/.test(nameLower)) return CARD_SKIN_REGISTRY.ewallet_motionpay;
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

  // 7. Type Fallbacks
  if (typeLower === 'cash') return CARD_SKIN_REGISTRY.cash_leather;
  if (typeLower === 'e-money' || typeLower === 'emoney') {
    return CARD_SKIN_REGISTRY.generic_emoney;
  }
  if (typeLower === 'e-wallet' || typeLower === 'ewallet') {
    return CARD_SKIN_REGISTRY.generic_ewallet;
  }
  if (typeLower === 'investment') return CARD_SKIN_REGISTRY.generic_investment;

  return CARD_SKIN_REGISTRY.generic_bank;
}

export const PICKER_CARD_SKINS: CardSkinConfig[] = [
  // Banks & Digital Banks
  CARD_SKIN_REGISTRY.bca_paspor_blue,
  CARD_SKIN_REGISTRY.bca_paspor_gold,
  CARD_SKIN_REGISTRY.bca_paspor_platinum,
  CARD_SKIN_REGISTRY.mandiri_bank,
  CARD_SKIN_REGISTRY.bni_bank,
  CARD_SKIN_REGISTRY.bri_bank,
  CARD_SKIN_REGISTRY.bsi_bank,
  CARD_SKIN_REGISTRY.seabank_id,
  CARD_SKIN_REGISTRY.neobank_bnc,
  CARD_SKIN_REGISTRY.blu_debit,
  CARD_SKIN_REGISTRY.jago_visa_purple,
  CARD_SKIN_REGISTRY.jago_visa_yellow,
  CARD_SKIN_REGISTRY.krom_visa,
  CARD_SKIN_REGISTRY.jenius_smbc,
  CARD_SKIN_REGISTRY.superbank_id,
  CARD_SKIN_REGISTRY.bank_saqu,
  CARD_SKIN_REGISTRY.allo_bank,
  CARD_SKIN_REGISTRY.hibank_id,
  CARD_SKIN_REGISTRY.line_bank,
  CARD_SKIN_REGISTRY.aladin_syariah,
  CARD_SKIN_REGISTRY.cimb_niaga,
  CARD_SKIN_REGISTRY.ocbc_nyala,
  CARD_SKIN_REGISTRY.permata_bank,
  CARD_SKIN_REGISTRY.danamon_bank,
  CARD_SKIN_REGISTRY.btn_bank,
  CARD_SKIN_REGISTRY.maybank_id,
  CARD_SKIN_REGISTRY.bank_mega,
  CARD_SKIN_REGISTRY.uob_tmrw,
  CARD_SKIN_REGISTRY.dbs_digibank,
  // E-Wallets
  CARD_SKIN_REGISTRY.ewallet_gopay,
  CARD_SKIN_REGISTRY.ewallet_ovo,
  CARD_SKIN_REGISTRY.ewallet_dana,
  CARD_SKIN_REGISTRY.ewallet_shopeepay,
  CARD_SKIN_REGISTRY.ewallet_linkaja,
  CARD_SKIN_REGISTRY.ewallet_astrapay,
  CARD_SKIN_REGISTRY.ewallet_isaku,
  CARD_SKIN_REGISTRY.ewallet_motionpay,
  // E-Money & Transit
  CARD_SKIN_REGISTRY.mandiri_emoney,
  CARD_SKIN_REGISTRY.bca_flazz_gen2,
  CARD_SKIN_REGISTRY.bni_tapcash,
  CARD_SKIN_REGISTRY.bri_brizzi,
  CARD_SKIN_REGISTRY.dki_jakcard,
  CARD_SKIN_REGISTRY.jaklingko_card,
  CARD_SKIN_REGISTRY.kmt_commuter,
  // Investment, Cash & Generic
  CARD_SKIN_REGISTRY.pegadaian_emas,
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
