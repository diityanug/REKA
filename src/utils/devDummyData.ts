import type {
  AppExportData,
  Category,
  InvestmentAsset,
  InvestmentSnapshot,
  Pocket,
  Transaction,
  TransactionItem,
  Wallet,
} from '../types';
import { computeDepositMaturityDate, diffDaysBetweenDates } from './deposits';

function makeLocalIso(
  year: number,
  month1Based: number,
  day: number,
  hour = 11,
  minute = 30
): string {
  const maxDay = new Date(year, month1Based, 0).getDate();
  const clamped = Math.min(Math.max(1, day), maxDay);
  return new Date(year, month1Based - 1, clamped, hour, minute, 0, 0).toISOString();
}

function makeLocalIsoOffset(
  base: Date,
  deltaDays: number,
  hour = 10,
  minute = 15
): string {
  const d = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + deltaDays,
    hour,
    minute,
    0,
    0
  );
  return d.toISOString();
}

function getMonthPair(
  base: Date,
  deltaMonths: number
): { year: number; month: number; key: string } {
  const d = new Date(base.getFullYear(), base.getMonth() + deltaMonths, 1);
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  return {
    year,
    month,
    key: `${year}-${String(month).padStart(2, '0')}`,
  };
}

function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateOffset(base: Date, deltaDays: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
  return formatLocalYmd(d);
}

/**
 * Generates a fresh, comprehensive all-units 6-month REKA backup JSON payload for full-app testing (__DEV__ only).
 * Replaces prior showcase fixtures with refreshed accounts, pockets, transactions, and full Portfolio coverage:
 * - 16 unified IDR accounts across ALL 6 account types (Bank, Credit Card, E-Wallet, E-Money, Investment, Cash)
 *   and ALL 16 flagship 1:1 card skins
 * - 10 Pockets across 4 banks (partial goals, 100% completed goal, and targetless pockets)
 * - 19 Portfolio assets across all 3 tabs:
 *   • 7 Investments covering Gold, Mutual Fund, Bonds, IDX & US USD Stocks, Crypto (unrealized loss), and Other
 *   • 8 Time Deposits spanning EVERY status (Matured · Ready, Matures today, Maturing soon, Active, Upcoming),
 *     ALL 6 tenors (14d, 1M, 3M, 6M, 12M, Custom 45d), ALL 3 rollover modes (Non-ARO, ARO, ARO+),
 *     and both tax regimes (20% PPh Final & 0% Tax-free including exact Rp 7.5M threshold)
 *   • 4 Foreign Currencies (USD, SGD, JPY with FX loss, EUR)
 * - 125+ transactions across 6 months covering ALL 18 expense & 8 income categories, ALL 8 payment methods,
 *   linked deposit placements & ARO interest history, linked investment buys, itemized receipts (tax & discount),
 *   same-account & cross-account transfers, Lent (unsettled / partial + repayment / settled) & Borrowed flows,
 *   Payday boundary dates, billion-scale IDR values, and archived deleted-account cases
 * - 3 Daily Routines + 2 Allocation Plans + Category Budgets
 */
export function buildDevDummyBackupJson(): string {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayYmd = formatLocalYmd(now);
  const currentDay = now.getDate();

  // =========================================================================
  // 1. WALLETS — 16 Fresh Unified IDR Accounts across ALL 6 Account Types
  // =========================================================================
  const wallets: Wallet[] = [
    {
      id: 'w_dummy_blu',
      name: 'bluAccount',
      type: 'Bank',
      balance: 54200000,
      currency: 'IDR',
      color: '#1E2024',
      accountNumber: '0091 7742 3108',
      cardSkin: 'blu_debit',
      sortOrder: 0,
    },
    {
      id: 'w_dummy_bca',
      name: 'BCA Primary',
      type: 'Bank',
      balance: 1265400000, // Rp 1.265.400.000 (billion-scale formatting check)
      currency: 'IDR',
      color: '#2563EB',
      accountNumber: '5218 3340 9127',
      cardSkin: 'bca_paspor_blue',
      sortOrder: 1,
    },
    {
      id: 'w_dummy_krom',
      name: 'Krom Bank',
      type: 'Bank',
      balance: 64500000,
      currency: 'IDR',
      color: '#6B1CF2',
      accountNumber: '4129 6602 1845',
      cardSkin: 'krom_visa',
      sortOrder: 2,
    },
    {
      id: 'w_dummy_jago',
      name: 'Bank Jago',
      type: 'Bank',
      balance: 38400000,
      currency: 'IDR',
      color: '#FFAA00',
      accountNumber: '4592 8014 2269',
      cardSkin: 'jago_visa_yellow',
      sortOrder: 3,
    },
    {
      id: 'w_dummy_seabank',
      name: 'SeaBank',
      type: 'Bank',
      balance: 28600000,
      currency: 'IDR',
      color: '#C8320A',
      accountNumber: '9018 4412 7730',
      cardSkin: 'seabank_id',
      sortOrder: 4,
    },
    {
      id: 'w_dummy_mandiri',
      name: 'Mandiri Business',
      type: 'Bank',
      balance: 720800000,
      currency: 'IDR',
      color: '#1D4ED8',
      accountNumber: '1324 0071 8842',
      cardSkin: 'mandiri_bank',
      sortOrder: 5,
    },
    {
      id: 'w_dummy_bni',
      name: 'BNI Taplus',
      type: 'Bank',
      balance: 49750000,
      currency: 'IDR',
      color: '#C8320A',
      accountNumber: '0887 4419 6320',
      cardSkin: 'bni_bank',
      sortOrder: 6,
    },
    {
      id: 'w_dummy_cc',
      name: 'BCA Visa Signature',
      type: 'Credit Card',
      balance: 15000000,
      currency: 'IDR',
      color: '#334155',
      accountNumber: '4556 9102 8841',
      cardSkin: 'generic_credit',
      sortOrder: 7,
    },
    {
      id: 'w_dummy_gopay',
      name: 'GoPay',
      type: 'E-Wallet',
      balance: 4150000,
      currency: 'IDR',
      color: '#0D9488',
      accountNumber: '0813-7720-9410',
      cardSkin: 'ewallet_gopay',
      sortOrder: 8,
    },
    {
      id: 'w_dummy_ovo',
      name: 'OVO Cash',
      type: 'E-Wallet',
      balance: 2140000,
      currency: 'IDR',
      color: '#5B3EB0',
      accountNumber: '0813-7720-9410',
      cardSkin: 'ewallet_ovo',
      sortOrder: 9,
    },
    {
      id: 'w_dummy_dana',
      name: 'DANA',
      type: 'E-Wallet',
      balance: 1680000,
      currency: 'IDR',
      color: '#0965B5',
      accountNumber: '0813-7720-9410',
      cardSkin: 'ewallet_dana',
      sortOrder: 10,
    },
    {
      id: 'w_dummy_flazz',
      name: 'BCA Flazz',
      type: 'E-Money',
      balance: 420000,
      currency: 'IDR',
      color: '#154C99',
      accountNumber: '6013 8841 2095',
      cardSkin: 'bca_flazz_gen2',
      sortOrder: 11,
    },
    {
      id: 'w_dummy_emoney',
      name: 'Mandiri e-Money',
      type: 'E-Money',
      balance: 315000,
      currency: 'IDR',
      color: '#003E7E',
      accountNumber: '6032 9104 3318',
      cardSkin: 'mandiri_emoney',
      sortOrder: 12,
    },
    {
      id: 'w_dummy_tapcash',
      name: 'BNI TapCash',
      type: 'E-Money',
      balance: 240000,
      currency: 'IDR',
      color: '#0066A4',
      accountNumber: '7546 1189 0042',
      cardSkin: 'bni_tapcash',
      sortOrder: 13,
    },
    {
      id: 'w_dummy_pegadaian',
      name: 'Pegadaian Gold',
      type: 'Investment',
      balance: 108500000,
      currency: 'IDR',
      color: '#006838',
      accountNumber: '6201 8812 5590',
      cardSkin: 'pegadaian_emas',
      sortOrder: 14,
    },
    {
      id: 'w_dummy_cash',
      name: 'Cash Wallet',
      type: 'Cash',
      balance: 1450000,
      currency: 'IDR',
      color: '#D97706',
      accountNumber: '',
      cardSkin: 'cash_leather',
      sortOrder: 15,
    },
  ];

  // =========================================================================
  // 2. POCKETS — 10 Fresh Pockets across 4 Banks (In-Progress, 100%, Targetless)
  // =========================================================================
  const pockets: Pocket[] = [
    // bluAccount (54.2M total -> 32.7M allocated, 21.5M unallocated Main)
    {
      id: 'p_dummy_blu_travel',
      walletId: 'w_dummy_blu',
      name: 'Kyoto Autumn Trip',
      balance: 16500000,
      targetAmount: 24000000,
      icon: 'Plane',
      color: '#0284C7',
    },
    {
      id: 'p_dummy_blu_gadget',
      walletId: 'w_dummy_blu',
      name: 'Workstation Fund',
      balance: 12000000,
      targetAmount: 12000000, // 100% completed goal state
      icon: 'Smartphone',
      color: '#10B981',
    },
    {
      id: 'p_dummy_blu_bills',
      walletId: 'w_dummy_blu',
      name: 'Household Bills',
      balance: 4200000,
      targetAmount: 0, // Targetless pocket
      icon: 'Zap',
      color: '#F59E0B',
    },
    // BCA Primary (1,265.4M total -> 843.5M allocated, 421.9M unallocated Main)
    {
      id: 'p_dummy_kpr',
      walletId: 'w_dummy_bca',
      name: 'House KPR',
      balance: 380000000,
      targetAmount: 1000000000,
      icon: 'mci:home-percent-outline',
      color: '#0EA5E9',
    },
    {
      id: 'p_dummy_emerg',
      walletId: 'w_dummy_bca',
      name: 'Emergency Vault',
      balance: 320000000,
      targetAmount: 360000000,
      icon: 'mci:safe-square-outline',
      color: '#10B981',
    },
    {
      id: 'p_dummy_gold',
      walletId: 'w_dummy_bca',
      name: 'Bullion Reserve',
      balance: 125000000,
      targetAmount: 180000000,
      icon: 'mci:gold',
      color: '#D97706',
    },
    {
      id: 'p_dummy_personal',
      walletId: 'w_dummy_bca',
      name: 'Self Care',
      balance: 18500000,
      targetAmount: 0,
      icon: 'mci:account-heart-outline',
      color: '#EC4899',
    },
    // Bank Jago (38.4M total -> 18.0M allocated, 20.4M unallocated Main)
    {
      id: 'p_dummy_jago_subs',
      walletId: 'w_dummy_jago',
      name: 'Digital Subs',
      balance: 3200000,
      targetAmount: 5000000,
      icon: 'Film',
      color: '#6366F1',
    },
    {
      id: 'p_dummy_jago_health',
      walletId: 'w_dummy_jago',
      name: 'Health Shield',
      balance: 14800000,
      targetAmount: 25000000,
      icon: 'HeartPulse',
      color: '#06B6D4',
    },
    // Mandiri Business (720.8M total -> 215.0M allocated, 505.8M unallocated Main)
    {
      id: 'p_dummy_tax',
      walletId: 'w_dummy_mandiri',
      name: 'Annual Tax',
      balance: 215000000,
      targetAmount: 300000000,
      icon: 'mci:scale-balance',
      color: '#6366F1',
    },
  ];

  // =========================================================================
  // 3. PORTFOLIO ASSETS — 7 Investments + 8 Diverse Time Deposits + 4 Valas FX
  // =========================================================================
  // Compute exact preset deposit dates relative to today so every status & tenor
  // renders deterministically on any calendar date.
  const depBluStart = formatDateOffset(now, -35);
  const depBluMaturity = computeDepositMaturityDate(depBluStart, '1m'); // Always matured 4-7d ago

  const depSeaStart = formatDateOffset(now, -14);
  const depSeaMaturity = todayYmd; // Exact 14d tenor -> Matures today

  const depKrom14Start = formatDateOffset(now, -11);
  const depKrom14Maturity = computeDepositMaturityDate(depKrom14Start, '14d'); // Always +3d (Maturing soon)

  const depJago3mStart = formatDateOffset(now, -86);
  const depJago3mMaturity = computeDepositMaturityDate(depJago3mStart, '3m'); // Always +3d..+6d (Maturing soon)

  const depKrom6mStart = formatDateOffset(now, -72);
  const depKrom6mMaturity = computeDepositMaturityDate(depKrom6mStart, '6m'); // Active mid-term (6M)

  const depBca12mStart = formatDateOffset(now, -118);
  const depBca12mMaturity = computeDepositMaturityDate(depBca12mStart, '12m'); // Active long-term (12M)

  const depMandiri45Start = formatDateOffset(now, -17);
  const depMandiri45Maturity = formatDateOffset(now, 28); // Exact custom 45d tenor

  const depBniUpcomingStart = formatDateOffset(now, 4);
  const depBniUpcomingMaturity = computeDepositMaturityDate(depBniUpcomingStart, '3m'); // Upcoming (Starts in 4d)

  const investmentAssets: InvestmentAsset[] = [
    // --- 3A. INVESTMENTS (7 holdings covering all 6 non-deposit/non-FX classes) ---
    {
      id: 'inv_dummy_gold',
      name: 'Antam CertiCard Gold',
      type: 'gold',
      platform: 'Pegadaian',
      currency: 'IDR',
      quantity: 30,
      unitLabel: 'g',
      costBasis: 42300000,
      currentValue: 51600000,
      notes: 'CertiCard bullion bars accumulated quarterly',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_rdpu',
      name: 'Manulife Dana Kas II',
      type: 'mutual_fund',
      platform: 'Bibit',
      currency: 'IDR',
      quantity: 24500,
      unitLabel: 'units',
      costBasis: 42000000,
      currentValue: 45180000,
      notes: 'T+1 liquid money market fund',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_bonds',
      name: 'SBN ST013-T2',
      type: 'bonds',
      platform: 'Bibit',
      currency: 'IDR',
      quantity: 60,
      unitLabel: 'units',
      costBasis: 60000000,
      currentValue: 62100000,
      notes: '6.40% p.a. floating-with-floor retail sukuk',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_idx_bmri',
      name: 'BMRI (Bank Mandiri)',
      type: 'stocks',
      platform: 'Stockbit',
      currency: 'IDR',
      quantity: 50,
      unitLabel: 'lots',
      costBasis: 29500000,
      currentValue: 33750000,
      notes: 'IDX dividend blue-chip position',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_us_aapl',
      name: 'AAPL (Apple Inc)',
      type: 'stocks',
      platform: 'Pluang',
      currency: 'USD',
      quantity: 15,
      unitLabel: 'shares',
      costBasis: 2925,
      currentValue: 3420,
      notes: 'US equity valued live in IDR',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_crypto_eth',
      name: 'Ethereum (ETH)',
      type: 'crypto',
      platform: 'Pintu',
      currency: 'IDR',
      quantity: 0.45,
      unitLabel: 'ETH',
      costBasis: 24750000,
      currentValue: 21600000, // Intentional unrealized loss for red P&L testing
      notes: 'Long-term DCA crypto sleeve',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_other_sc',
      name: 'SME Supply Chain Pool',
      type: 'other',
      platform: 'KoinWorks',
      currency: 'IDR',
      quantity: 1,
      unitLabel: '',
      costBasis: 15000000,
      currentValue: 16050000,
      notes: '120-day insured invoice pool',
      updatedAt: nowIso,
    },

    // --- 3B. TIME DEPOSITS (8 contracts covering ALL statuses, tenors, rollovers & tax rules) ---
    {
      id: 'inv_dummy_dep_blu_1m',
      name: 'bluDeposit 1M',
      type: 'deposit',
      platform: 'blu by BCA Digital',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 18000000,
      currentValue: 18000000,
      interestRate: 5.0,
      taxRate: 20,
      startDate: depBluStart,
      maturityDate: depBluMaturity,
      tenorDays: diffDaysBetweenDates(depBluStart, depBluMaturity),
      rolloverMode: 'non_aro',
      notes: 'Matured contract ready to disburse to bluAccount',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_seabank_14d',
      name: 'SeaBank Flash 14d',
      type: 'deposit',
      platform: 'SeaBank',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 12000000,
      currentValue: 12000000,
      interestRate: 6.0,
      taxRate: 20,
      startDate: depSeaStart,
      maturityDate: depSeaMaturity,
      tenorDays: diffDaysBetweenDates(depSeaStart, depSeaMaturity),
      rolloverMode: 'aro',
      notes: 'Matures today — ready for ARO rollover or disbursement',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_krom_14d',
      name: 'Krom Flex 14d',
      type: 'deposit',
      platform: 'Krom Bank',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 5000000,
      currentValue: 5000000,
      interestRate: 7.0,
      taxRate: 0, // Tax-exempt (<= Rp 7.5M PP 131/2000)
      startDate: depKrom14Start,
      maturityDate: depKrom14Maturity,
      tenorDays: diffDaysBetweenDates(depKrom14Start, depKrom14Maturity),
      rolloverMode: 'non_aro',
      notes: 'Short 14-day tax-free cash parking maturing soon',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_jago_3m',
      name: 'Jago Deposit 3M',
      type: 'deposit',
      platform: 'Bank Jago',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 25000000,
      currentValue: 25000000,
      interestRate: 6.5,
      taxRate: 20,
      startDate: depJago3mStart,
      maturityDate: depJago3mMaturity,
      tenorDays: diffDaysBetweenDates(depJago3mStart, depJago3mMaturity),
      rolloverMode: 'aro_plus',
      notes: 'Compounding ARO+ reserve maturing this week',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_krom_6m',
      name: 'Krom Max 6M',
      type: 'deposit',
      platform: 'Krom Bank',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 50000000,
      currentValue: 50000000,
      interestRate: 8.25,
      taxRate: 20,
      startDate: depKrom6mStart,
      maturityDate: depKrom6mMaturity,
      tenorDays: diffDaysBetweenDates(depKrom6mStart, depKrom6mMaturity),
      rolloverMode: 'aro',
      notes: 'High-yield 6-month ARO contract (second cycle)',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_bca_12m',
      name: 'BCA Deposito 12M',
      type: 'deposit',
      platform: 'BCA',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 150000000,
      currentValue: 150000000,
      interestRate: 3.75,
      taxRate: 20,
      startDate: depBca12mStart,
      maturityDate: depBca12mMaturity,
      tenorDays: diffDaysBetweenDates(depBca12mStart, depBca12mMaturity),
      rolloverMode: 'aro_plus',
      notes: 'Core 12-month compounding reserve at BCA',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_mandiri_45d',
      name: 'Mandiri Deposito 45d',
      type: 'deposit',
      platform: 'Bank Mandiri',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 7500000, // Exact Rp 7.5M tax-exempt boundary
      currentValue: 7500000,
      interestRate: 4.25,
      taxRate: 0,
      startDate: depMandiri45Start,
      maturityDate: depMandiri45Maturity,
      tenorDays: diffDaysBetweenDates(depMandiri45Start, depMandiri45Maturity),
      rolloverMode: 'non_aro',
      notes: 'Custom 45-day tenor at exact Rp 7.5M tax-exempt threshold',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_dep_bni_3m',
      name: 'BNI Deposito Scheduled',
      type: 'deposit',
      platform: 'BNI',
      currency: 'IDR',
      quantity: 0,
      unitLabel: '',
      costBasis: 35000000,
      currentValue: 35000000,
      interestRate: 4.5,
      taxRate: 20,
      startDate: depBniUpcomingStart,
      maturityDate: depBniUpcomingMaturity,
      tenorDays: diffDaysBetweenDates(depBniUpcomingStart, depBniUpcomingMaturity),
      rolloverMode: 'non_aro',
      notes: 'Forward-dated 3-month placement starting in 4 days',
      updatedAt: nowIso,
    },

    // --- 3C. FOREIGN CURRENCIES / VALAS (4 holdings: USD, SGD, JPY [loss], EUR) ---
    {
      id: 'inv_dummy_fx_usd',
      name: 'US Dollar',
      type: 'fx',
      platform: 'bluValas',
      currency: 'IDR',
      quantity: 2400,
      unitLabel: 'USD',
      costBasis: 37680000, // Avg Rp 15,700 -> gain at live rate
      currentValue: 38880000,
      notes: 'US travel & equity settlement cash',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_sgd',
      name: 'Singapore Dollar',
      type: 'fx',
      platform: 'OCBC Valas',
      currency: 'IDR',
      quantity: 1500,
      unitLabel: 'SGD',
      costBasis: 17700000, // Avg Rp 11,800 -> gain
      currentValue: 18150000,
      notes: 'Singapore work trip buffer',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_jpy',
      name: 'Japanese Yen',
      type: 'fx',
      platform: 'BCA Valas',
      currency: 'IDR',
      quantity: 220000,
      unitLabel: 'JPY',
      costBasis: 24200000, // Avg Rp 110 -> slight FX loss at ~105
      currentValue: 23100000,
      notes: 'Kyoto autumn trip yen reserve',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_eur',
      name: 'Euro',
      type: 'fx',
      platform: 'Jenius Valas',
      currency: 'IDR',
      quantity: 600,
      unitLabel: 'EUR',
      costBasis: 10380000, // Avg Rp 17,300 -> gain
      currentValue: 10620000,
      notes: 'Europe holiday reserve',
      updatedAt: nowIso,
    },
  ];

  // =========================================================================
  // 4. CATEGORIES — Complete 18 Expense + 8 Income Categories
  // =========================================================================
  const categories: Category[] = [
    // Expense (18)
    { id: 'cat_e_food', name: 'Food & Dining', type: 'expense', icon: 'Utensils', color: '#CC785C', isDefault: true },
    { id: 'cat_e_snacks', name: 'Coffee & Snacks', type: 'expense', icon: 'Coffee', color: '#D97706', isDefault: true },
    { id: 'cat_e_trans', name: 'Transport', type: 'expense', icon: 'Route', color: '#0284C7', isDefault: true },
    { id: 'cat_e_veh', name: 'Vehicle & Fuel', type: 'expense', icon: 'Fuel', color: '#EF4444', isDefault: true },
    { id: 'cat_e_shop', name: 'Shopping', type: 'expense', icon: 'ShoppingCart', color: '#EC4899', isDefault: true },
    { id: 'cat_e_house', name: 'Housing & KPR', type: 'expense', icon: 'mci:home-percent-outline', color: '#0EA5E9', isDefault: true },
    { id: 'cat_e_bills', name: 'Bills & Utilities', type: 'expense', icon: 'Zap', color: '#C64545', isDefault: true },
    { id: 'cat_e_subs', name: 'Subscriptions', type: 'expense', icon: 'Film', color: '#6366F1', isDefault: true },
    { id: 'cat_e_health', name: 'Health & Medical', type: 'expense', icon: 'HeartPulse', color: '#06B6D4', isDefault: true },
    { id: 'cat_e_fit', name: 'Fitness & Gym', type: 'expense', icon: 'Dumbbell', color: '#F97316', isDefault: true },
    { id: 'cat_e_personal', name: 'Personal', type: 'expense', icon: 'mci:account-heart-outline', color: '#A855F7', isDefault: true },
    { id: 'cat_e_family', name: 'Family', type: 'expense', icon: 'mci:human-male-female-child', color: '#E11D48', isDefault: true },
    { id: 'cat_e_charity', name: 'Charity & Gifts', type: 'expense', icon: 'mci:hand-heart-outline', color: '#14B8A6', isDefault: true },
    { id: 'cat_e_ent', name: 'Entertainment', type: 'expense', icon: 'Gamepad2', color: '#8B5CF6', isDefault: true },
    { id: 'cat_e_travel', name: 'Travel', type: 'expense', icon: 'Plane', color: '#F59E0B', isDefault: true },
    { id: 'cat_e_edu', name: 'Education', type: 'expense', icon: 'GraduationCap', color: '#3B82F6', isDefault: true },
    { id: 'cat_e_ins', name: 'Insurance & Tax', type: 'expense', icon: 'mci:scale-balance', color: '#10B981', isDefault: true },
    { id: 'cat_e_other', name: 'Others', type: 'expense', icon: 'CircleEllipsis', color: '#78716C', isDefault: true },
    // Income (8)
    { id: 'cat_i_sal', name: 'Salary', type: 'income', icon: 'DollarSign', color: '#059669', isDefault: true },
    { id: 'cat_i_biz', name: 'Freelance / Business', type: 'income', icon: 'Briefcase', color: '#0EA5E9', isDefault: true },
    { id: 'cat_i_bon', name: 'Bonus', type: 'income', icon: 'Award', color: '#F59E0B', isDefault: true },
    { id: 'cat_i_inv', name: 'Investments', type: 'income', icon: 'TrendingUp', color: '#0284C7', isDefault: true },
    { id: 'cat_i_int', name: 'Interest', type: 'income', icon: 'Percent', color: '#14B8A6', isDefault: true },
    { id: 'cat_i_allow', name: 'Allowance', type: 'income', icon: 'HandCoins', color: '#10B981', isDefault: true },
    { id: 'cat_i_gift', name: 'Gift', type: 'income', icon: 'Gift', color: '#EC4899', isDefault: true },
    { id: 'cat_i_other', name: 'Others', type: 'income', icon: 'CircleEllipsis', color: '#059669', isDefault: true },
  ];

  // =========================================================================
  // 5. TRANSACTIONS — 6 Months Covering ALL Categories, Methods & Edge Cases
  // =========================================================================
  const transactions: Transaction[] = [];
  const transactionItems: TransactionItem[] = [];
  let seq = 1;
  const pushTx = (
    tx: Omit<Transaction, 'id' | 'taxAmount' | 'discountAmount'> & {
      id?: string;
      taxAmount?: number;
      discountAmount?: number;
    }
  ) => {
    transactions.push({
      notes: '',
      imageUri: '',
      ...tx,
      id: tx.id || `tx_dummy_${seq++}`,
      taxAmount: tx.taxAmount ?? 0,
      discountAmount: tx.discountAmount ?? 0,
    });
  };

  // Seed 6 months (offset -5..0) for 6M TrendChart, Weeks chart, and sticky month headers
  const monthlyScale = [0.86, 0.94, 0.91, 1.08, 0.96, 1.0];
  for (let offset = -5; offset <= 0; offset += 1) {
    const { year, month } = getMonthPair(now, offset);
    const scale = monthlyScale[offset + 5];
    const safeDay = (d: number) =>
      offset === 0 ? Math.min(d, Math.max(1, currentDay)) : d;

    // Monthly Salary on BCA Primary (25th in prior months, early in current month)
    const salaryDay = offset === 0 ? safeDay(2) : 25;
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: '',
      merchantName: 'Monthly Product Lead Salary',
      category: 'Salary',
      type: 'income',
      amount: 52000000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, salaryDay, 9, 0),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly payroll deposit',
    });

    // Mortgage auto-debit from House KPR pocket
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: 'p_dummy_kpr',
      merchantName: 'BCA KPR Monthly Installment',
      category: 'Housing & KPR',
      type: 'expense',
      amount: 17500000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(4), 10, 0),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly mortgage auto-debit',
    });

    // Utilities via Virtual Account from bluAccount Household Bills pocket
    pushTx({
      walletId: 'w_dummy_blu',
      pocketId: 'p_dummy_blu_bills',
      merchantName: 'PLN & PAM Jaya Utilities',
      category: 'Bills & Utilities',
      type: 'expense',
      amount: Math.round(1480000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(6), 14, 15),
      paymentMethod: 'Virtual Account',
      notes: 'Monthly electricity and water',
    });

    // Shopping via BCA Visa Signature (Credit Card payment method + account type)
    pushTx({
      walletId: 'w_dummy_cc',
      pocketId: '',
      merchantName: 'MUJI & Blibli Official',
      category: 'Shopping',
      type: 'expense',
      amount: Math.round(2450000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(9), 19, 40),
      paymentMethod: 'Credit Card',
      notes: 'Home essentials and apparel',
    });

    // Groceries & Dining on BCA Primary
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: '',
      merchantName: 'Papaya Fresh Gallery',
      category: 'Food & Dining',
      type: 'expense',
      amount: Math.round(1950000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(12), 18, 25),
      paymentMethod: 'Debit Card',
      notes: 'Monthly pantry restock',
    });

    // Self Care from BCA Self Care pocket
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: 'p_dummy_personal',
      merchantName: 'Grooming & Skincare',
      category: 'Personal',
      type: 'expense',
      amount: Math.round(690000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(16), 16, 10),
      paymentMethod: 'QRIS',
      notes: 'Monthly personal care',
    });

    // Subscriptions on Bank Jago Digital Subs pocket
    pushTx({
      walletId: 'w_dummy_jago',
      pocketId: 'p_dummy_jago_subs',
      merchantName: 'Apple One, Spotify & Notion',
      category: 'Subscriptions',
      type: 'expense',
      amount: 389000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(11), 8, 30),
      paymentMethod: 'Debit Card',
      notes: 'Monthly digital subscriptions',
    });

    // Bank Interest yield on SeaBank
    pushTx({
      walletId: 'w_dummy_seabank',
      pocketId: '',
      merchantName: 'SeaBank Daily Interest Payout',
      category: 'Interest',
      type: 'income',
      amount: Math.round(285000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(20), 6, 30),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly flexible savings interest',
    });

    // Mandiri Business B2B Retainer + Tax
    pushTx({
      walletId: 'w_dummy_mandiri',
      pocketId: '',
      merchantName: 'Design Systems Advisory',
      category: 'Freelance / Business',
      type: 'income',
      amount: Math.round(58000000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(7), 11, 20),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly B2B retainer invoice',
    });
    pushTx({
      walletId: 'w_dummy_mandiri',
      pocketId: 'p_dummy_tax',
      merchantName: 'PPh 25 Monthly Installment',
      category: 'Insurance & Tax',
      type: 'expense',
      amount: Math.round(8200000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(15), 13, 45),
      paymentMethod: 'Virtual Account',
      notes: 'Monthly income tax remittance',
    });

    // GoPay food delivery (E-Wallet payment method)
    pushTx({
      walletId: 'w_dummy_gopay',
      pocketId: '',
      merchantName: 'GoFood Office Lunches',
      category: 'Food & Dining',
      type: 'expense',
      amount: Math.round(860000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(8), 12, 15),
      paymentMethod: 'E-Wallet',
      notes: 'Weekday lunch deliveries',
    });

    // Cash fuel refill (Cash payment method)
    pushTx({
      walletId: 'w_dummy_cash',
      pocketId: '',
      merchantName: 'Shell V-Power Refill',
      category: 'Vehicle & Fuel',
      type: 'expense',
      amount: Math.round(490000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(17), 17, 20),
      paymentMethod: 'Cash',
      notes: 'Full tank petrol refill',
    });

    // Payday cycle boundary verification entries (23rd & 24th of previous month)
    if (offset === -1) {
      pushTx({
        walletId: 'w_dummy_gopay',
        pocketId: '',
        merchantName: 'Payday Eve Ramen (23rd)',
        category: 'Food & Dining',
        type: 'expense',
        amount: 195000,
        currency: 'IDR',
        timestamp: makeLocalIso(year, month, 23, 19, 30),
        paymentMethod: 'QRIS',
        notes: 'Payday boundary check: 23rd',
      });
      pushTx({
        walletId: 'w_dummy_bca',
        pocketId: '',
        merchantName: 'Payday Supermarket Run (24th)',
        category: 'Shopping',
        type: 'expense',
        amount: 585000,
        currency: 'IDR',
        timestamp: makeLocalIso(year, month, 24, 15, 0),
        paymentMethod: 'Debit Card',
        notes: 'Payday boundary check: 24th',
      });
    }
  }

  // =========================================================================
  // 6. LINKED PORTFOLIO & TIME DEPOSIT ACTIVITY (for Detail Activity & Delete Revert)
  // =========================================================================
  pushTx({
    id: 'tx_dummy_dep_place_blu',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Place bluDeposit 1M',
    category: 'Transfer',
    type: 'expense',
    amount: 18000000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -35, 10, 15),
    paymentMethod: 'Time Deposit',
    notes: `5% p.a. • Matures ${depBluMaturity}`,
    investmentAssetId: 'inv_dummy_dep_blu_1m',
    investmentAction: 'buy',
  });
  pushTx({
    id: 'tx_dummy_dep_place_seabank',
    walletId: 'w_dummy_seabank',
    pocketId: '',
    merchantName: 'Place SeaBank Flash 14d',
    category: 'Transfer',
    type: 'expense',
    amount: 12000000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -14, 9, 40),
    paymentMethod: 'Time Deposit',
    notes: `6% p.a. • Matures ${depSeaMaturity}`,
    investmentAssetId: 'inv_dummy_dep_seabank_14d',
    investmentAction: 'buy',
  });
  pushTx({
    id: 'tx_dummy_dep_place_jago',
    walletId: 'w_dummy_jago',
    pocketId: '',
    merchantName: 'Place Jago Deposit 3M',
    category: 'Transfer',
    type: 'expense',
    amount: 25000000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -86, 11, 20),
    paymentMethod: 'Time Deposit',
    notes: `6.5% p.a. • Matures ${depJago3mMaturity}`,
    investmentAssetId: 'inv_dummy_dep_jago_3m',
    investmentAction: 'buy',
  });
  pushTx({
    id: 'tx_dummy_dep_place_krom',
    walletId: 'w_dummy_krom',
    pocketId: '',
    merchantName: 'Place Krom Max 6M',
    category: 'Transfer',
    type: 'expense',
    amount: 50000000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -145, 10, 5),
    paymentMethod: 'Time Deposit',
    notes: `8.25% p.a. • Initial 6M placement`,
    investmentAssetId: 'inv_dummy_dep_krom_6m',
    investmentAction: 'buy',
  });
  pushTx({
    id: 'tx_dummy_dep_int_krom',
    walletId: 'w_dummy_krom',
    pocketId: '',
    merchantName: 'Interest · Krom Max 6M',
    category: 'Interest',
    type: 'income',
    amount: 1654521,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -72, 8, 0),
    paymentMethod: 'Bank Transfer',
    notes: `ARO rollover • Matures ${depKrom6mMaturity}`,
    investmentAssetId: 'inv_dummy_dep_krom_6m',
    investmentAction: 'sell',
  });
  pushTx({
    id: 'tx_dummy_inv_buy_gold',
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_gold',
    merchantName: 'Buy Antam CertiCard Gold',
    category: 'Transfer',
    type: 'expense',
    amount: 14100000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -22, 13, 30),
    paymentMethod: 'Investment',
    notes: '10g CertiCard top-up • Qty: 10',
    investmentAssetId: 'inv_dummy_gold',
    investmentAction: 'buy',
  });
  pushTx({
    id: 'tx_dummy_inv_buy_bmri',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Buy BMRI (Bank Mandiri)',
    category: 'Transfer',
    type: 'expense',
    amount: 11800000,
    currency: 'IDR',
    timestamp: makeLocalIsoOffset(now, -18, 10, 45),
    paymentMethod: 'Investment',
    notes: 'Added 20 lots on pullback • Qty: 20',
    investmentAssetId: 'inv_dummy_idx_bmri',
    investmentAction: 'buy',
  });

  // =========================================================================
  // 7. HIGH-VALUE & BILLION-SCALE STRESS-TEST TRANSACTIONS
  // =========================================================================
  const curr = getMonthPair(now, 0);
  const m1 = getMonthPair(now, -1);
  const m2 = getMonthPair(now, -2);
  const m3 = getMonthPair(now, -3);
  const dCurr = (d: number) => Math.min(d, Math.max(1, currentDay));

  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BSD Apartment Unit Sale',
    category: 'Investments',
    type: 'income',
    amount: 1420000000, // Rp 1.42B
    currency: 'IDR',
    timestamp: makeLocalIso(m2.year, m2.month, 14, 11, 0),
    paymentMethod: 'Bank Transfer',
    notes: 'Notary closing settlement',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_kpr',
    merchantName: 'Townhouse Down Payment',
    category: 'Housing & KPR',
    type: 'expense',
    amount: 980000000, // Rp 980M
    currency: 'IDR',
    timestamp: makeLocalIso(m2.year, m2.month, 19, 14, 30),
    paymentMethod: 'Bank Transfer',
    notes: 'Primary residence down payment',
  });
  pushTx({
    walletId: 'w_dummy_mandiri',
    pocketId: '',
    merchantName: 'Archipelago Enterprise Milestone',
    category: 'Freelance / Business',
    type: 'income',
    amount: 365000000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(3), 10, 15),
    paymentMethod: 'Bank Transfer',
    notes: 'Annual consulting delivery',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_emerg',
    merchantName: 'BMRI Dividend & ST013 Coupon',
    category: 'Investments',
    type: 'income',
    amount: 142500000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(4), 9, 45),
    paymentMethod: 'Bank Transfer',
    notes: 'Annual dividend and sukuk payout',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Kitchen & Cabinetry Remodel',
    category: 'Housing & KPR',
    type: 'expense',
    amount: 118000000,
    currency: 'IDR',
    timestamp: makeLocalIso(m3.year, m3.month, 21, 15, 10),
    paymentMethod: 'Bank Transfer',
    notes: 'Final interior renovation invoice',
  });

  // =========================================================================
  // 8. CURRENT-MONTH COMPLETE CATEGORY COVERAGE (ALL 18 Expense + ALL 8 Income)
  //    + BCA Primary 50+ tx pagination stress test
  // =========================================================================
  const richCurrentMonthSeed: {
    walletId: string;
    pocketId?: string;
    merchantName: string;
    category: string;
    type: 'expense' | 'income';
    amount: number;
    day: number;
    hour: number;
    minute: number;
    method: string;
    notes?: string;
    monthTarget?: { year: number; month: number };
  }[] = [
    { walletId: 'w_dummy_bca', merchantName: 'Mall Basement Parking', category: 'Vehicle & Fuel', type: 'expense', amount: 12000, day: 1, hour: 8, minute: 45, method: 'QRIS', notes: 'Morning errand parking' },
    { walletId: 'w_dummy_krom', merchantName: 'Fore Coffee Oat Latte', category: 'Coffee & Snacks', type: 'expense', amount: 39000, day: 1, hour: 15, minute: 10, method: 'QRIS', notes: 'Afternoon caffeine boost' },
    { walletId: 'w_dummy_bca', merchantName: 'Bluebird Airport Transfer', category: 'Transport', type: 'expense', amount: 185000, day: 2, hour: 17, minute: 30, method: 'QRIS', notes: 'Terminal 3 pickup' },
    { walletId: 'w_dummy_blu', merchantName: 'Marugame Udon Lunch', category: 'Food & Dining', type: 'expense', amount: 112000, day: 2, hour: 12, minute: 20, method: 'QRIS', notes: 'Quick weekday lunch' },
    { walletId: 'w_dummy_jago', pocketId: 'p_dummy_jago_subs', merchantName: 'ChatGPT Plus & Cloud Storage', category: 'Subscriptions', type: 'expense', amount: 345000, day: 3, hour: 9, minute: 15, method: 'Debit Card', notes: 'Monthly productivity stack' },
    { walletId: 'w_dummy_blu', pocketId: 'p_dummy_blu_bills', merchantName: 'CBN Fiber 300Mbps', category: 'Bills & Utilities', type: 'expense', amount: 615000, day: 4, hour: 13, minute: 0, method: 'Virtual Account', notes: 'Home fiber internet' },
    { walletId: 'w_dummy_jago', pocketId: 'p_dummy_jago_health', merchantName: 'Watsons Pharmacy & Checkup', category: 'Health & Medical', type: 'expense', amount: 428000, day: 5, hour: 16, minute: 25, method: 'Debit Card', notes: 'Supplements and lab kit' },
    { walletId: 'w_dummy_cc', merchantName: 'Celebrity Fitness Membership', category: 'Fitness & Gym', type: 'expense', amount: 895000, day: 6, hour: 7, minute: 30, method: 'Credit Card', notes: 'Monthly gym dues' },
    { walletId: 'w_dummy_bca', merchantName: 'Kintan Buffet Family Dinner', category: 'Food & Dining', type: 'expense', amount: 785000, day: 7, hour: 19, minute: 45, method: 'Debit Card', notes: 'Weekend family dinner' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_personal', merchantName: 'Optik Seis Contact Lenses', category: 'Health & Medical', type: 'expense', amount: 940000, day: 8, hour: 11, minute: 15, method: 'Debit Card', notes: 'Quarterly optical refill' },
    { walletId: 'w_dummy_blu', pocketId: 'p_dummy_blu_travel', merchantName: 'ANA Jakarta–Osaka Deposit', category: 'Travel', type: 'expense', amount: 5400000, day: 9, hour: 14, minute: 50, method: 'Virtual Account', notes: 'Kyoto trip airfare booking' },
    { walletId: 'w_dummy_cc', merchantName: 'O’Reilly & Frontend Masters', category: 'Education', type: 'expense', amount: 1290000, day: 10, hour: 15, minute: 20, method: 'Credit Card', notes: 'Engineering learning renewal' },
    { walletId: 'w_dummy_bca', merchantName: 'Year-End Performance Bonus', category: 'Bonus', type: 'income', amount: 31500000, day: 11, hour: 10, minute: 20, method: 'Bank Transfer', notes: 'Annual KPI bonus' },
    { walletId: 'w_dummy_ovo', merchantName: 'CGV Velvet & Snacks', category: 'Entertainment', type: 'expense', amount: 340000, day: 12, hour: 20, minute: 15, method: 'E-Wallet', notes: 'Saturday movie night' },
    { walletId: 'w_dummy_bca', merchantName: 'Toyota 40k Periodic Service', category: 'Vehicle & Fuel', type: 'expense', amount: 3850000, day: 14, hour: 10, minute: 40, method: 'Debit Card', notes: 'Scheduled service & alignment' },
    { walletId: 'w_dummy_bca', merchantName: 'Parents Monthly Support', category: 'Family', type: 'expense', amount: 11000000, day: 15, hour: 13, minute: 15, method: 'Bank Transfer', notes: 'Monthly family transfer' },
    { walletId: 'w_dummy_dana', merchantName: 'Kitabisa Education Fund', category: 'Charity & Gifts', type: 'expense', amount: 2250000, day: 15, hour: 15, minute: 30, method: 'E-Wallet', notes: 'Community scholarship donation' },
    { walletId: 'w_dummy_bni', merchantName: 'Shared Household Allowance', category: 'Allowance', type: 'income', amount: 4200000, day: 16, hour: 9, minute: 0, method: 'Bank Transfer', notes: 'Monthly household pool' },
    { walletId: 'w_dummy_cc', merchantName: 'Visa Signature Miles Cashback', category: 'Gift', type: 'income', amount: 550000, day: 16, hour: 9, minute: 25, method: 'Credit Card', notes: 'Statement cashback credit' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_personal', merchantName: '5àSec Dry Cleaning', category: 'Personal', type: 'expense', amount: 235000, day: 17, hour: 17, minute: 0, method: 'QRIS', notes: 'Blazers and shirts' },
    { walletId: 'w_dummy_bca', merchantName: 'Standing Desk & Monitor Arm', category: 'Shopping', type: 'expense', amount: 6950000, day: 18, hour: 16, minute: 15, method: 'Bank Transfer', notes: 'Home studio desk upgrade' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_emerg', merchantName: 'ST013 Monthly Coupon', category: 'Investments', type: 'income', amount: 3200000, day: 19, hour: 8, minute: 30, method: 'Bank Transfer', notes: 'Retail sukuk monthly yield' },
    { walletId: 'w_dummy_bca', merchantName: 'Notary e-Meterai & Courier', category: 'Others', type: 'expense', amount: 68000, day: 19, hour: 14, minute: 10, method: 'QRIS', notes: 'Document legal stamp' },
    { walletId: 'w_dummy_blu', merchantName: 'Balance Reconciliation', category: 'Others', type: 'income', amount: 95000, day: 20, hour: 10, minute: 5, method: 'Bank Transfer', notes: 'Bank fee waiver refund' },
    { walletId: 'w_dummy_pegadaian', merchantName: 'Gold Savings Monthly Deposit', category: 'Investments', type: 'income', amount: 3000000, day: 12, hour: 10, minute: 0, method: 'Bank Transfer', notes: 'Recurring 1.8g bullion top-up' },
    // Commute & E-Money smart contextual icons (Flazz, e-Money, TapCash)
    { walletId: 'w_dummy_flazz', merchantName: 'KRL Commuter Line', category: 'Transport', type: 'expense', amount: 6000, day: 16, hour: 7, minute: 45, method: 'E-Money', notes: 'Morning station tap-in' },
    { walletId: 'w_dummy_emoney', merchantName: 'MRT Jakarta', category: 'Transport', type: 'expense', amount: 9000, day: 16, hour: 8, minute: 25, method: 'E-Money', notes: 'Fatmawati to Bundaran HI' },
    { walletId: 'w_dummy_tapcash', merchantName: 'TransJakarta Feeder Bus', category: 'Transport', type: 'expense', amount: 3500, day: 16, hour: 18, minute: 10, method: 'E-Money', notes: 'Evening station feeder' },
    // Prior-month extras on BCA Primary to push pagination past 50 items
    { walletId: 'w_dummy_bca', merchantName: 'Prudential Family Health Plan', category: 'Insurance & Tax', type: 'expense', amount: 15200000, day: 22, hour: 10, minute: 10, method: 'Bank Transfer', notes: 'Annual medical coverage', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'Local Library Book Drive', category: 'Charity & Gifts', type: 'expense', amount: 4200000, day: 15, hour: 11, minute: 30, method: 'Bank Transfer', notes: 'Annual charity pledge', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'Alila Ubud Weekend Escape', category: 'Travel', type: 'expense', amount: 8650000, day: 11, hour: 15, minute: 0, method: 'Debit Card', notes: 'Weekend family getaway', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'FamilyMart Quick Restock', category: 'Shopping', type: 'expense', amount: 94500, day: 15, hour: 17, minute: 40, method: 'Debit Card', notes: 'Household snacks and drinks', monthTarget: m1 },
  ];

  for (const item of richCurrentMonthSeed) {
    const targetM = item.monthTarget || curr;
    const dayVal = item.monthTarget ? item.day : dCurr(item.day);
    pushTx({
      walletId: item.walletId,
      pocketId: item.pocketId || '',
      merchantName: item.merchantName,
      category: item.category,
      type: item.type,
      amount: item.amount,
      currency: 'IDR',
      timestamp: makeLocalIso(targetM.year, targetM.month, dayVal, item.hour, item.minute),
      paymentMethod: item.method,
      notes: item.notes || '',
    });
  }

  // =========================================================================
  // 9. ITEMIZED RECEIPTS (transactionItems + taxAmount + discountAmount)
  // =========================================================================
  pushTx({
    id: 'tx_dummy_receipt_grocery',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'FoodHall Fresh Market',
    category: 'Food & Dining',
    type: 'expense',
    amount: 518500,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(13), 18, 20),
    paymentMethod: 'Debit Card',
    notes: 'Weekly scanned grocery receipt',
    taxAmount: 53500,
    discountAmount: 30000,
  });
  transactionItems.push(
    {
      id: 'item_dummy_g1',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Australian Striploin 500g',
      quantity: 1,
      unitPrice: 215000,
      totalPrice: 215000,
      category: 'Food & Dining',
    },
    {
      id: 'item_dummy_g2',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Oatside Barista Blend 1L',
      quantity: 2,
      unitPrice: 44000,
      totalPrice: 88000,
      category: 'Coffee & Snacks',
    },
    {
      id: 'item_dummy_g3',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Japanese Fuji Apples Pack',
      quantity: 1,
      unitPrice: 112000,
      totalPrice: 112000,
      category: 'Food & Dining',
    },
    {
      id: 'item_dummy_g4',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Wholegrain Country Sourdough',
      quantity: 1,
      unitPrice: 80000,
      totalPrice: 80000,
      category: 'Coffee & Snacks',
    }
  );

  pushTx({
    id: 'tx_dummy_receipt_cafe',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Common Grounds Coffee',
    category: 'Coffee & Snacks',
    type: 'expense',
    amount: 214500,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(14), 14, 15),
    paymentMethod: 'QRIS',
    notes: 'Product sync coffee catch-up',
    taxAmount: 19500,
    discountAmount: 0,
  });
  transactionItems.push(
    {
      id: 'item_dummy_c1',
      transactionId: 'tx_dummy_receipt_cafe',
      name: 'Iced Magic Espresso',
      quantity: 2,
      unitPrice: 65000,
      totalPrice: 130000,
      category: 'Coffee & Snacks',
    },
    {
      id: 'item_dummy_c2',
      transactionId: 'tx_dummy_receipt_cafe',
      name: 'Almond Pain au Chocolat',
      quantity: 1,
      unitPrice: 65000,
      totalPrice: 65000,
      category: 'Coffee & Snacks',
    }
  );

  // =========================================================================
  // 10. TRANSFERS (Same-Account Pocket, Cross-Account Main, Cross-Account Pocket)
  // =========================================================================
  const pocketTrTs = makeLocalIso(curr.year, curr.month, dCurr(14), 12, 40);
  pushTx({
    id: 'tx_dummy_tr_p_out',
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_personal',
    merchantName: 'BCA Primary: Self Care to Bullion Reserve',
    category: 'Transfer',
    type: 'expense',
    amount: 4500000,
    currency: 'IDR',
    timestamp: pocketTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly bullion reserve top-up',
    transferPairId: 'tx_dummy_tr_p_in',
  });
  pushTx({
    id: 'tx_dummy_tr_p_in',
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_gold',
    merchantName: 'BCA Primary: Self Care to Bullion Reserve',
    category: 'Transfer',
    type: 'income',
    amount: 4500000,
    currency: 'IDR',
    timestamp: pocketTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly bullion reserve top-up',
    transferPairId: 'tx_dummy_tr_p_out',
  });

  const bankTrTs = makeLocalIso(curr.year, curr.month, dCurr(4), 16, 15);
  pushTx({
    id: 'tx_dummy_tr_w_out',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BCA Primary to GoPay',
    category: 'Transfer',
    type: 'expense',
    amount: 3500000,
    currency: 'IDR',
    timestamp: bankTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly e-wallet reload',
    transferPairId: 'tx_dummy_tr_w_in',
  });
  pushTx({
    id: 'tx_dummy_tr_w_in',
    walletId: 'w_dummy_gopay',
    pocketId: '',
    merchantName: 'BCA Primary to GoPay',
    category: 'Transfer',
    type: 'income',
    amount: 3500000,
    currency: 'IDR',
    timestamp: bankTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly e-wallet reload',
    transferPairId: 'tx_dummy_tr_w_out',
  });

  const bluTrTs = makeLocalIso(curr.year, curr.month, dCurr(10), 11, 20);
  pushTx({
    id: 'tx_dummy_tr_blu_out',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BCA Primary to bluAccount (Kyoto Autumn Trip)',
    category: 'Transfer',
    type: 'expense',
    amount: 5000000,
    currency: 'IDR',
    timestamp: bluTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly Kyoto trip saving',
    transferPairId: 'tx_dummy_tr_blu_in',
  });
  pushTx({
    id: 'tx_dummy_tr_blu_in',
    walletId: 'w_dummy_blu',
    pocketId: 'p_dummy_blu_travel',
    merchantName: 'BCA Primary to bluAccount (Kyoto Autumn Trip)',
    category: 'Transfer',
    type: 'income',
    amount: 5000000,
    currency: 'IDR',
    timestamp: bluTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly Kyoto trip saving',
    transferPairId: 'tx_dummy_tr_blu_out',
  });

  // =========================================================================
  // 11. LENT & BORROWED — ALL 3 Lent States (Unsettled, Partial, Settled) + Borrowed
  // =========================================================================
  // 11a. Partial Lent Receivable + 1 Child Repayment
  pushTx({
    id: 'tx_dummy_lent_parent',
    walletId: 'w_dummy_gopay',
    pocketId: '',
    merchantName: 'Padel Court & Dinner Split',
    category: 'Food & Dining',
    type: 'expense',
    amount: 1600000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(8), 21, 0),
    paymentMethod: 'QRIS',
    notes: 'Covered group booking for Reza',
    isLent: true,
    lentTo: 'Reza',
    lentRepaidAmount: 650000,
    lentStatus: 'partial',
  });
  pushTx({
    id: 'tx_dummy_lent_repay_1',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Repayment from Reza',
    category: 'Others',
    type: 'income',
    amount: 650000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(13), 10, 30),
    paymentMethod: 'Bank Transfer',
    notes: 'First partial repayment',
    lentParentTxId: 'tx_dummy_lent_parent',
  });

  // 11b. Unsettled Lent Receivable
  pushTx({
    id: 'tx_dummy_lent_unsettled',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Java Jazz Ticket Advance',
    category: 'Entertainment',
    type: 'expense',
    amount: 950000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(15), 11, 10),
    paymentMethod: 'Virtual Account',
    notes: 'Booked festival pass for Nadya',
    isLent: true,
    lentTo: 'Nadya',
    lentRepaidAmount: 0,
    lentStatus: 'unsettled',
  });

  // 11c. Settled Lent Receivable + Full Repayment
  pushTx({
    id: 'tx_dummy_lent_settled',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Bandung Villa Split',
    category: 'Travel',
    type: 'expense',
    amount: 1350000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(5), 16, 40),
    paymentMethod: 'Bank Transfer',
    notes: 'Shared weekend villa with Kevin',
    isLent: true,
    lentTo: 'Kevin',
    lentRepaidAmount: 1350000,
    lentStatus: 'settled',
  });
  pushTx({
    id: 'tx_dummy_lent_settled_repay',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Repayment from Kevin',
    category: 'Others',
    type: 'income',
    amount: 1350000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(9), 18, 5),
    paymentMethod: 'Bank Transfer',
    notes: 'Settled in full',
    lentParentTxId: 'tx_dummy_lent_settled',
  });

  // 11d. Borrowed (Payable) — Income tagged with isLent: true
  pushTx({
    id: 'tx_dummy_borrowed_parent',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Group Lens Rental Deposit',
    category: 'Others',
    type: 'income',
    amount: 2250000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(11), 13, 0),
    paymentMethod: 'Bank Transfer',
    notes: 'Temporary shoot deposit from Farhan',
    isLent: true,
    lentTo: 'Farhan',
    lentRepaidAmount: 0,
    lentStatus: 'unsettled',
  });

  // =========================================================================
  // 12. ARCHIVED DELETED-ACCOUNT CASES (Expense, Income, Transfers)
  // =========================================================================
  const decYear = curr.month === 12 ? curr.year : curr.year - 1;
  const decDay = (d: number) => (curr.month === 12 ? dCurr(d) : d);

  pushTx({
    id: 'tx_dummy_del_exp',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'ShopeePay Legacy',
    pocketId: '',
    merchantName: 'Midnight Martabak Delivery',
    category: 'Food & Dining',
    type: 'expense',
    amount: 118000,
    currency: 'IDR',
    timestamp: makeLocalIso(decYear, 12, decDay(6), 19, 45),
    paymentMethod: 'E-Wallet',
    notes: 'Archived expense from closed account',
  });
  pushTx({
    id: 'tx_dummy_del_inc',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'ShopeePay Legacy',
    pocketId: '',
    merchantName: 'Marketplace Promo Rebate',
    category: 'Gift',
    type: 'income',
    amount: 245000,
    currency: 'IDR',
    timestamp: makeLocalIso(decYear, 12, decDay(5), 11, 20),
    paymentMethod: 'E-Wallet',
    notes: 'Archived rebate from closed account',
  });

  const delTr1Ts = makeLocalIso(decYear, 12, decDay(7), 14, 30);
  pushTx({
    id: 'tx_dummy_del_tr1_out',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'ShopeePay Legacy',
    pocketId: '',
    merchantName: 'ShopeePay Legacy to BCA Primary',
    category: 'Transfer',
    type: 'expense',
    amount: 1150000,
    currency: 'IDR',
    timestamp: delTr1Ts,
    paymentMethod: 'Transfer',
    notes: 'Final balance sweep before closing',
    transferPairId: 'tx_dummy_del_tr1_in',
  });
  pushTx({
    id: 'tx_dummy_del_tr1_in',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'ShopeePay Legacy to BCA Primary',
    category: 'Transfer',
    type: 'income',
    amount: 1150000,
    currency: 'IDR',
    timestamp: delTr1Ts,
    paymentMethod: 'Transfer',
    notes: 'Final balance sweep before closing',
    transferPairId: 'tx_dummy_del_tr1_out',
    pairedDeletedWalletName: 'ShopeePay Legacy',
  });

  const delTr2Ts = makeLocalIso(decYear, 12, decDay(4), 16, 10);
  pushTx({
    id: 'tx_dummy_del_tr2_out',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BCA Primary to Permata Legacy',
    category: 'Transfer',
    type: 'expense',
    amount: 2200000,
    currency: 'IDR',
    timestamp: delTr2Ts,
    paymentMethod: 'Transfer',
    notes: 'Transfer prior to closing Permata Legacy',
    transferPairId: 'tx_dummy_del_tr2_in',
    pairedDeletedWalletName: 'Permata Legacy',
  });
  pushTx({
    id: 'tx_dummy_del_tr2_in',
    walletId: 'w_dummy_deleted_permata',
    deletedWalletName: 'Permata Legacy',
    pocketId: '',
    merchantName: 'BCA Primary to Permata Legacy',
    category: 'Transfer',
    type: 'income',
    amount: 2200000,
    currency: 'IDR',
    timestamp: delTr2Ts,
    paymentMethod: 'Transfer',
    notes: 'Transfer prior to closing Permata Legacy',
    transferPairId: 'tx_dummy_del_tr2_out',
  });

  // =========================================================================
  // 13. BUDGETS, ALLOCATION PLANS & DAILY ROUTINES
  // =========================================================================
  const prev = getMonthPair(now, -1);
  const sampleCatBudgetsIdr = {
    'Housing & KPR': 20000000,
    'Food & Dining': 5000000,
    Family: 12000000,
    Shopping: 9000000,
    'Bills & Utilities': 2800000,
    Personal: 2200000,
    Travel: 7500000,
    'Vehicle & Fuel': 4500000,
    Subscriptions: 850000,
  };
  const totalBudgetIdr = Object.values(sampleCatBudgetsIdr).reduce((a, b) => a + b, 0);

  const sampleAllocationPlansIdr = [
    {
      id: 'plan_dummy_payday',
      title: 'Payday Core Split',
      currency: 'IDR',
      items: [
        { id: 'pi_1', label: 'House KPR', amount: 17500000 },
        { id: 'pi_2', label: 'Emergency Vault', amount: 10000000 },
        { id: 'pi_3', label: 'Deposit Ladder', amount: 8000000 },
        { id: 'pi_4', label: 'Household Bills', amount: 4200000 },
      ],
      createdAt: nowIso,
    },
    {
      id: 'plan_dummy_bonus',
      title: 'Bonus & Yield Plan',
      currency: 'IDR',
      items: [
        { id: 'pi_5', label: 'Annual Tax', amount: 14000000 },
        { id: 'pi_6', label: 'Kyoto Autumn Trip', amount: 7500000 },
        { id: 'pi_7', label: 'Health Shield', amount: 3500000 },
      ],
      createdAt: nowIso,
    },
  ];

  const sampleRoutines = [
    {
      id: 'routine_dummy_commute',
      name: 'Weekday Commute',
      icon: 'mci:train',
      activeDays: [1, 2, 3, 4, 5],
      items: [
        {
          id: 'ri_dummy_krl',
          merchantName: 'KRL Commuter Line',
          amount: 6000,
          type: 'expense' as const,
          category: 'Transport',
          walletId: 'w_dummy_flazz',
          pocketId: '',
          paymentMethod: 'E-Money',
          notes: 'Station tap-in & out',
        },
        {
          id: 'ri_dummy_mrt',
          merchantName: 'MRT Jakarta',
          amount: 9000,
          type: 'expense' as const,
          category: 'Transport',
          walletId: 'w_dummy_emoney',
          pocketId: '',
          paymentMethod: 'E-Money',
          notes: 'Fatmawati to Bundaran HI',
        },
        {
          id: 'ri_dummy_feeder',
          merchantName: 'TransJakarta Feeder',
          amount: 3500,
          type: 'expense' as const,
          category: 'Transport',
          walletId: 'w_dummy_tapcash',
          pocketId: '',
          paymentMethod: 'E-Money',
          notes: 'Evening feeder bus',
        },
      ],
      createdAt: nowIso,
    },
    {
      id: 'routine_dummy_daily_fuel',
      name: 'Morning Coffee & Lunch',
      icon: 'Coffee',
      activeDays: [1, 2, 3, 4, 5],
      lastLoggedDate: todayYmd, // Showcases "Done today" state immediately on Home
      items: [
        {
          id: 'ri_dummy_coffee',
          merchantName: 'Fore Coffee',
          amount: 34000,
          type: 'expense' as const,
          category: 'Coffee & Snacks',
          walletId: 'w_dummy_gopay',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Iced Americano',
        },
        {
          id: 'ri_dummy_lunch',
          merchantName: 'Office Foodcourt Lunch',
          amount: 52000,
          type: 'expense' as const,
          category: 'Food & Dining',
          walletId: 'w_dummy_blu',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Weekday office lunch',
        },
      ],
      createdAt: nowIso,
    },
    {
      id: 'routine_dummy_mixed',
      name: 'Friday Yield & Giving',
      icon: 'Repeat',
      activeDays: [5],
      items: [
        {
          id: 'ri_dummy_yield',
          merchantName: 'SeaBank Weekly Interest',
          amount: 95000,
          type: 'income' as const,
          category: 'Interest',
          walletId: 'w_dummy_seabank',
          pocketId: '',
          paymentMethod: 'Bank Transfer',
          notes: 'Weekly savings yield',
        },
        {
          id: 'ri_dummy_charity',
          merchantName: 'Friday Donation Box',
          amount: 50000,
          type: 'expense' as const,
          category: 'Charity & Gifts',
          walletId: 'w_dummy_jago',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Weekly giving',
        },
      ],
      createdAt: nowIso,
    },
  ];

  const investmentSnapshots: InvestmentSnapshot[] = (() => {
    const out: InvestmentSnapshot[] = [];
    const pushSeries = (
      assetId: string,
      qty: number,
      points: readonly { offsetDays: number; unitPrice: number; source?: InvestmentSnapshot['source'] }[]
    ) => {
      points.forEach((pt, idx) => {
        const snapDate = formatDateOffset(now, pt.offsetDays);
        const value = qty > 0 ? Math.round(qty * pt.unitPrice) : Math.round(pt.unitPrice);
        out.push({
          id: `snap_${assetId}_${snapDate}`,
          assetId,
          snapshotDate: snapDate,
          recordedAt: makeLocalIsoOffset(now, pt.offsetDays, 10, 0),
          value,
          unitPrice: qty > 0 ? pt.unitPrice : 0,
          quantity: qty,
          source: pt.source || (idx === 0 ? 'initial' : 'update'),
        });
      });
    };

    // Antam Gold: >1 year history (tests 1W, 1M, 1Y, ALL active + 3Y/5Y empty)
    pushSeries('inv_dummy_gold', 30, [
      { offsetDays: -395, unitPrice: 1380000, source: 'initial' },
      { offsetDays: -350, unitPrice: 1410000 },
      { offsetDays: -290, unitPrice: 1465000 },
      { offsetDays: -230, unitPrice: 1440000 },
      { offsetDays: -170, unitPrice: 1520000 },
      { offsetDays: -110, unitPrice: 1595000 },
      { offsetDays: -60, unitPrice: 1630000 },
      { offsetDays: -28, unitPrice: 1655000 },
      { offsetDays: -21, unitPrice: 1672000 },
      { offsetDays: -14, unitPrice: 1660000 },
      { offsetDays: -6, unitPrice: 1685000 },
      { offsetDays: -5, unitPrice: 1692000 },
      { offsetDays: -4, unitPrice: 1692000 },
      { offsetDays: -3, unitPrice: 1705000 },
      { offsetDays: -2, unitPrice: 1698000 },
      { offsetDays: -1, unitPrice: 1712000 },
      { offsetDays: 0, unitPrice: 1720000 },
    ]);

    // RDPU: 45 days smooth daily money-market NAV climb (tests 1W, 1M, ALL active + 1Y empty)
    pushSeries('inv_dummy_rdpu', 24500, [
      { offsetDays: -45, unitPrice: 1831.2, source: 'initial' },
      { offsetDays: -30, unitPrice: 1835.4 },
      { offsetDays: -20, unitPrice: 1838.1 },
      { offsetDays: -12, unitPrice: 1840.2 },
      { offsetDays: -6, unitPrice: 1841.9 },
      { offsetDays: -5, unitPrice: 1842.3 },
      { offsetDays: -4, unitPrice: 1842.3 },
      { offsetDays: -3, unitPrice: 1842.8 },
      { offsetDays: -2, unitPrice: 1843.2 },
      { offsetDays: -1, unitPrice: 1843.7 },
      { offsetDays: 0, unitPrice: 1844.08 },
    ]);

    // ETH: 20 days downward trend (tests red chart line)
    pushSeries('inv_dummy_crypto_eth', 0.45, [
      { offsetDays: -20, unitPrice: 55000000, source: 'initial' },
      { offsetDays: -14, unitPrice: 52800000 },
      { offsetDays: -6, unitPrice: 51200000 },
      { offsetDays: -4, unitPrice: 50400000 },
      { offsetDays: -2, unitPrice: 49100000 },
      { offsetDays: -1, unitPrice: 48600000 },
      { offsetDays: 0, unitPrice: 48000000 },
    ]);

    // FX USD: 35 days daily FX movement (tests 1W, 1M, ALL for Valas)
    pushSeries('inv_dummy_fx_usd', 2400, [
      { offsetDays: -35, unitPrice: 15700, source: 'initial' },
      { offsetDays: -24, unitPrice: 15840, source: 'fx_refresh' },
      { offsetDays: -14, unitPrice: 15950, source: 'fx_refresh' },
      { offsetDays: -6, unitPrice: 16050, source: 'fx_refresh' },
      { offsetDays: -4, unitPrice: 16120, source: 'fx_refresh' },
      { offsetDays: -2, unitPrice: 16090, source: 'fx_refresh' },
      { offsetDays: -1, unitPrice: 16160, source: 'fx_refresh' },
      { offsetDays: 0, unitPrice: 16200, source: 'fx_refresh' },
    ]);

    // FX JPY: 12 days slight dip (tests red FX chart + sub-100 rate formatting)
    pushSeries('inv_dummy_fx_jpy', 220000, [
      { offsetDays: -12, unitPrice: 110, source: 'initial' },
      { offsetDays: -6, unitPrice: 108.5, source: 'fx_refresh' },
      { offsetDays: -3, unitPrice: 106.8, source: 'fx_refresh' },
      { offsetDays: -1, unitPrice: 105.6, source: 'fx_refresh' },
      { offsetDays: 0, unitPrice: 105, source: 'fx_refresh' },
    ]);

    return out;
  })();

  const payload: AppExportData = {
    version: 1,
    exportedAt: nowIso,
    settings: {
      defaults_seeded_v1: '1',
      categories_v2_migrated: '1',
      transport_icon_neutral_v1: '1',
      usd_idr_rate: '16200',
      budget_cycle_day: '1',
      budget_cycle_weekend_adjust: '1',
      daily_routines_v1: JSON.stringify(sampleRoutines),
      allocation_plans_IDR: JSON.stringify(sampleAllocationPlansIdr),
      [`category_budgets_${curr.key}_IDR`]: JSON.stringify(sampleCatBudgetsIdr),
      [`monthly_budget_${curr.key}_IDR`]: String(totalBudgetIdr),
      [`category_budgets_${prev.key}_IDR`]: JSON.stringify(sampleCatBudgetsIdr),
      [`monthly_budget_${prev.key}_IDR`]: String(totalBudgetIdr),
    },
    wallets,
    pockets,
    categories,
    transactions,
    transactionItems,
    investmentAssets,
    investmentSnapshots,
  };

  return JSON.stringify(payload);
}
