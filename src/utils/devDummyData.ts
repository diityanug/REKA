import type {
  AppExportData,
  Category,
  InvestmentAsset,
  Pocket,
  Transaction,
  TransactionItem,
  Wallet,
} from '../types';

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

/**
 * Generates a comprehensive, all-units 6-month REKA backup JSON payload for full-app testing (__DEV__ only).
 * Covers every unit & feature across Home, Tracker, Portfolio, and Modals:
 * - 16 unified IDR accounts across ALL 6 account types (Bank, Credit Card, E-Wallet, E-Money, Investment, Cash)
 *   and ALL flagship 1:1 card skins
 * - 10 Pockets across 4 banks (in-progress goal, 100% completed goal, and targetless pocket)
 * - 12 Portfolio assets: ALL 7 investment classes (Gold, Mutual Fund, Bonds, IDX & US USD Stocks, Time Deposit,
 *   Crypto, Other) with both gains & losses + 4 Foreign Currencies (USD, SGD, JPY, EUR)
 * - 120+ transactions across 6 months covering ALL 18 expense & 8 income categories, ALL 8 payment methods,
 *   micro-to-billion IDR scales, Payday Cycle boundary dates (23rd/24th), itemized receipts (transactionItems
 *   with tax & discount), same-account & cross-account transfers, Lent (unsettled / partial + repayment /
 *   settled) & Borrowed flows, balance adjustment, and archived deleted-account cases
 * - 3 Daily Routines (expense-only, done-today, and mixed income+expense) + 2 Allocation Plans + Category Budgets
 */
export function buildDevDummyBackupJson(): string {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayYmd = formatLocalYmd(now);
  const currentDay = now.getDate();

  // =========================================================================
  // 1. WALLETS — 16 Unified IDR Accounts across ALL 6 Account Types
  // =========================================================================
  const wallets: Wallet[] = [
    {
      id: 'w_dummy_blu',
      name: 'bluAccount',
      type: 'Bank',
      balance: 48750000,
      currency: 'IDR',
      color: '#1E2024',
      accountNumber: '0085 4120 8840',
      cardSkin: 'blu_debit',
      sortOrder: 0,
    },
    {
      id: 'w_dummy_bca',
      name: 'BCA Primary',
      type: 'Bank',
      balance: 1485600000, // Rp 1.485.600.000 (1.48B stress test)
      currency: 'IDR',
      color: '#2563EB',
      accountNumber: '5210 8820 4419',
      cardSkin: 'bca_paspor_blue',
      sortOrder: 1,
    },
    {
      id: 'w_dummy_krom',
      name: 'Krom Bank',
      type: 'Bank',
      balance: 34200000,
      currency: 'IDR',
      color: '#6B1CF2',
      accountNumber: '4128 0091 4812',
      cardSkin: 'krom_visa',
      sortOrder: 2,
    },
    {
      id: 'w_dummy_jago',
      name: 'Bank Jago',
      type: 'Bank',
      balance: 26850000,
      currency: 'IDR',
      color: '#FFAA00',
      accountNumber: '4590 2210 7734',
      cardSkin: 'jago_visa_yellow',
      sortOrder: 3,
    },
    {
      id: 'w_dummy_seabank',
      name: 'SeaBank',
      type: 'Bank',
      balance: 19450000,
      currency: 'IDR',
      color: '#C8320A',
      accountNumber: '9012 3301 9021',
      cardSkin: 'seabank_id',
      sortOrder: 4,
    },
    {
      id: 'w_dummy_mandiri',
      name: 'Mandiri Business',
      type: 'Bank',
      balance: 845200000,
      currency: 'IDR',
      color: '#1D4ED8',
      accountNumber: '1320 0088 9901',
      cardSkin: 'mandiri_bank',
      sortOrder: 5,
    },
    {
      id: 'w_dummy_bni',
      name: 'BNI Taplus',
      type: 'Bank',
      balance: 62300000,
      currency: 'IDR',
      color: '#C8320A',
      accountNumber: '0882 1190 5678',
      cardSkin: 'bni_bank',
      sortOrder: 6,
    },
    {
      id: 'w_dummy_cc',
      name: 'BCA Visa Signature',
      type: 'Credit Card',
      balance: 12500000,
      currency: 'IDR',
      color: '#334155',
      accountNumber: '4556 7712 3904',
      cardSkin: 'generic_credit',
      sortOrder: 7,
    },
    {
      id: 'w_dummy_gopay',
      name: 'GoPay',
      type: 'E-Wallet',
      balance: 3450000,
      currency: 'IDR',
      color: '#0D9488',
      accountNumber: '0812-8890-4412',
      cardSkin: 'ewallet_gopay',
      sortOrder: 8,
    },
    {
      id: 'w_dummy_ovo',
      name: 'OVO Cash',
      type: 'E-Wallet',
      balance: 1825000,
      currency: 'IDR',
      color: '#5B3EB0',
      accountNumber: '0812-8890-4412',
      cardSkin: 'ewallet_ovo',
      sortOrder: 9,
    },
    {
      id: 'w_dummy_dana',
      name: 'DANA',
      type: 'E-Wallet',
      balance: 1290000,
      currency: 'IDR',
      color: '#0965B5',
      accountNumber: '0812-8890-4412',
      cardSkin: 'ewallet_dana',
      sortOrder: 10,
    },
    {
      id: 'w_dummy_flazz',
      name: 'BCA Flazz',
      type: 'E-Money',
      balance: 385000,
      currency: 'IDR',
      color: '#154C99',
      accountNumber: '6013 5502 1104',
      cardSkin: 'bca_flazz_gen2',
      sortOrder: 11,
    },
    {
      id: 'w_dummy_emoney',
      name: 'Mandiri e-Money',
      type: 'E-Money',
      balance: 275000,
      currency: 'IDR',
      color: '#003E7E',
      accountNumber: '6032 7719 8821',
      cardSkin: 'mandiri_emoney',
      sortOrder: 12,
    },
    {
      id: 'w_dummy_tapcash',
      name: 'BNI TapCash',
      type: 'E-Money',
      balance: 195000,
      currency: 'IDR',
      color: '#0066A4',
      accountNumber: '7546 0021 4412',
      cardSkin: 'bni_tapcash',
      sortOrder: 13,
    },
    {
      id: 'w_dummy_pegadaian',
      name: 'Pegadaian Gold',
      type: 'Investment',
      balance: 96400000,
      currency: 'IDR',
      color: '#006838',
      accountNumber: '6201 3340 1248',
      cardSkin: 'pegadaian_emas',
      sortOrder: 14,
    },
    {
      id: 'w_dummy_cash',
      name: 'Cash Wallet',
      type: 'Cash',
      balance: 1150000,
      currency: 'IDR',
      color: '#D97706',
      accountNumber: '',
      cardSkin: 'cash_leather',
      sortOrder: 15,
    },
  ];

  // =========================================================================
  // 2. POCKETS — 10 Pockets across 4 Banks (Partial Goal, 100% Goal, No Goal)
  // =========================================================================
  const pockets: Pocket[] = [
    // bluAccount (48.75M total -> 32M allocated, 16.75M unallocated Main)
    {
      id: 'p_dummy_blu_travel',
      walletId: 'w_dummy_blu',
      name: 'Japan Trip',
      balance: 18500000,
      targetAmount: 25000000,
      icon: 'Plane',
      color: '#0284C7',
    },
    {
      id: 'p_dummy_blu_gadget',
      walletId: 'w_dummy_blu',
      name: 'Laptop Upgrade',
      balance: 10000000,
      targetAmount: 10000000, // 100% completed goal state
      icon: 'Smartphone',
      color: '#10B981',
    },
    {
      id: 'p_dummy_blu_bills',
      walletId: 'w_dummy_blu',
      name: 'Monthly Bills',
      balance: 3500000,
      targetAmount: 0, // Targetless pocket
      icon: 'Zap',
      color: '#F59E0B',
    },
    // BCA Primary (1,485.6M total -> 940M allocated, 545.6M unallocated Main)
    {
      id: 'p_dummy_kpr',
      walletId: 'w_dummy_bca',
      name: 'Home Mortgage',
      balance: 420000000,
      targetAmount: 1200000000,
      icon: 'mci:home-percent-outline',
      color: '#0EA5E9',
    },
    {
      id: 'p_dummy_emerg',
      walletId: 'w_dummy_bca',
      name: 'Emergency Fund',
      balance: 350000000,
      targetAmount: 400000000,
      icon: 'mci:safe-square-outline',
      color: '#10B981',
    },
    {
      id: 'p_dummy_gold',
      walletId: 'w_dummy_bca',
      name: 'Gold Reserve',
      balance: 145000000,
      targetAmount: 200000000,
      icon: 'mci:gold',
      color: '#D97706',
    },
    {
      id: 'p_dummy_personal',
      walletId: 'w_dummy_bca',
      name: 'Personal Care',
      balance: 25000000,
      targetAmount: 0,
      icon: 'mci:account-heart-outline',
      color: '#EC4899',
    },
    // Bank Jago (26.85M total -> 14M allocated, 12.85M unallocated Main)
    {
      id: 'p_dummy_jago_subs',
      walletId: 'w_dummy_jago',
      name: 'Subscriptions',
      balance: 2500000,
      targetAmount: 5000000,
      icon: 'Film',
      color: '#6366F1',
    },
    {
      id: 'p_dummy_jago_health',
      walletId: 'w_dummy_jago',
      name: 'Medical Buffer',
      balance: 11500000,
      targetAmount: 20000000,
      icon: 'HeartPulse',
      color: '#06B6D4',
    },
    // Mandiri Business (845.2M total -> 260M allocated, 585.2M unallocated Main)
    {
      id: 'p_dummy_tax',
      walletId: 'w_dummy_mandiri',
      name: 'Tax Reserve',
      balance: 260000000,
      targetAmount: 350000000,
      icon: 'mci:scale-balance',
      color: '#6366F1',
    },
  ];

  // =========================================================================
  // 3. PORTFOLIO ASSETS — ALL 7 Investment Classes + 4 Foreign Currencies (FX)
  // =========================================================================
  const investmentAssets: InvestmentAsset[] = [
    // Investments (7/7 asset types: gold, mutual_fund, bonds, stocks [IDR + USD], deposit, crypto, other)
    {
      id: 'inv_dummy_gold',
      name: 'Antam Fine Gold',
      type: 'gold',
      platform: 'Pegadaian',
      currency: 'IDR',
      quantity: 25,
      unitLabel: 'g',
      costBasis: 34250000,
      currentValue: 41875000,
      notes: 'CertiCard bars accumulated monthly',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_rdpu',
      name: 'Sucorinvest Money Market',
      type: 'mutual_fund',
      platform: 'Bibit',
      currency: 'IDR',
      quantity: 18420,
      unitLabel: 'units',
      costBasis: 30000000,
      currentValue: 32640000,
      notes: 'Liquid money market mutual fund',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_bonds',
      name: 'SBN ORI026-T3',
      type: 'bonds',
      platform: 'Bibit',
      currency: 'IDR',
      quantity: 50,
      unitLabel: 'units',
      costBasis: 50000000,
      currentValue: 51750000,
      notes: '6.30% p.a. fixed monthly coupon',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_idx_bbca',
      name: 'BBCA (Bank Central Asia)',
      type: 'stocks',
      platform: 'Stockbit',
      currency: 'IDR',
      quantity: 35,
      unitLabel: 'lots',
      costBasis: 32200000,
      currentValue: 35875000,
      notes: 'Long-term IDX blue-chip core',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_us_nvda',
      name: 'NVDA (NVIDIA Corp)',
      type: 'stocks',
      platform: 'Pluang',
      currency: 'USD',
      quantity: 12,
      unitLabel: 'shares',
      costBasis: 1480,
      currentValue: 1695,
      notes: 'US equity valued live in IDR',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_deposit',
      name: 'Krom Max Deposit 6M',
      type: 'deposit',
      platform: 'Krom Bank',
      currency: 'IDR',
      quantity: 1,
      unitLabel: '',
      costBasis: 25000000,
      currentValue: 26087500,
      notes: '8.75% p.a. maturing next quarter',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_crypto_btc',
      name: 'Bitcoin (BTC)',
      type: 'crypto',
      platform: 'Pintu',
      currency: 'IDR',
      quantity: 0.012,
      unitLabel: 'BTC',
      costBasis: 18500000,
      currentValue: 16920000, // Intentional unrealized loss for red P&L testing
      notes: 'DCA position (volatile)',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_other_p2p',
      name: 'Invoice Financing Pool',
      type: 'other',
      platform: 'Akseleran',
      currency: 'IDR',
      quantity: 1,
      unitLabel: '',
      costBasis: 10000000,
      currentValue: 10680000,
      notes: '90-day corporate invoice pool',
      updatedAt: nowIso,
    },
    // Foreign Currencies / Valas (4 currencies: USD, SGD, JPY [loss], EUR)
    {
      id: 'inv_dummy_fx_usd',
      name: 'US Dollar',
      type: 'fx',
      platform: 'bluValas',
      currency: 'IDR',
      quantity: 1850,
      unitLabel: 'USD',
      costBasis: 28860000, // Avg Rp 15,600 -> gain at live rate
      currentValue: 29600000,
      notes: 'Travel & USD equity reserve',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_sgd',
      name: 'Singapore Dollar',
      type: 'fx',
      platform: 'bluValas',
      currency: 'IDR',
      quantity: 1200,
      unitLabel: 'SGD',
      costBasis: 14160000, // Avg Rp 11,800 -> gain
      currentValue: 14400000,
      notes: 'SG weekend trip buffer',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_jpy',
      name: 'Japanese Yen',
      type: 'fx',
      platform: 'BCA Valas',
      currency: 'IDR',
      quantity: 150000,
      unitLabel: 'JPY',
      costBasis: 16350000, // Avg Rp 109 -> slight FX loss at ~105
      currentValue: 15750000,
      notes: 'Autumn Tokyo trip cash',
      updatedAt: nowIso,
    },
    {
      id: 'inv_dummy_fx_eur',
      name: 'Euro',
      type: 'fx',
      platform: 'Jenius Valas',
      currency: 'IDR',
      quantity: 450,
      unitLabel: 'EUR',
      costBasis: 7740000, // Avg Rp 17,200 -> gain
      currentValue: 7875000,
      notes: 'Europe conference savings',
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
  const monthlyScale = [0.84, 0.95, 0.88, 1.06, 0.93, 1.0];
  for (let offset = -5; offset <= 0; offset += 1) {
    const { year, month } = getMonthPair(now, offset);
    const scale = monthlyScale[offset + 5];
    const safeDay = (d: number) =>
      offset === 0 ? Math.min(d, Math.max(1, currentDay)) : d;

    // Monthly Salary on BCA Primary (Payday 24th in prior months, early in current month)
    const salaryDay = offset === 0 ? safeDay(2) : 24;
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: '',
      merchantName: 'Monthly Executive Salary',
      category: 'Salary',
      type: 'income',
      amount: 46500000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, salaryDay, 9, 0),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly payroll deposit',
    });

    // Mortgage auto-debit from Home Mortgage pocket
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: 'p_dummy_kpr',
      merchantName: 'BCA Home Mortgage',
      category: 'Housing & KPR',
      type: 'expense',
      amount: 19500000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(4), 10, 0),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly KPR auto-debit',
    });

    // Utilities via Virtual Account from bluAccount Monthly Bills pocket
    pushTx({
      walletId: 'w_dummy_blu',
      pocketId: 'p_dummy_blu_bills',
      merchantName: 'PLN Electricity & Water',
      category: 'Bills & Utilities',
      type: 'expense',
      amount: Math.round(1650000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(6), 14, 10),
      paymentMethod: 'Virtual Account',
      notes: 'Home electricity and water bill',
    });

    // Shopping via BCA Visa Signature (Credit Card payment method + account type!)
    pushTx({
      walletId: 'w_dummy_cc',
      pocketId: '',
      merchantName: 'Uniqlo & Tokopedia Official',
      category: 'Shopping',
      type: 'expense',
      amount: Math.round(2850000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(9), 20, 5),
      paymentMethod: 'Credit Card',
      notes: 'Apparel and home supplies',
    });

    // Groceries & Dining on BCA Primary
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: '',
      merchantName: 'GrandLucky & Family Dinner',
      category: 'Food & Dining',
      type: 'expense',
      amount: Math.round(2250000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(12), 19, 15),
      paymentMethod: 'Debit Card',
      notes: 'Monthly groceries and dinner',
    });

    // Personal Care from BCA Personal Care pocket
    pushTx({
      walletId: 'w_dummy_bca',
      pocketId: 'p_dummy_personal',
      merchantName: 'Skincare & Barbershop',
      category: 'Personal',
      type: 'expense',
      amount: Math.round(780000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(16), 16, 30),
      paymentMethod: 'QRIS',
      notes: 'Monthly grooming routine',
    });

    // Subscriptions on Bank Jago Subscriptions pocket
    pushTx({
      walletId: 'w_dummy_jago',
      pocketId: 'p_dummy_jago_subs',
      merchantName: 'Netflix, Spotify & iCloud+',
      category: 'Subscriptions',
      type: 'expense',
      amount: 345000,
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(11), 8, 20),
      paymentMethod: 'Debit Card',
      notes: 'Monthly digital bundle',
    });

    // Bank Interest yield on SeaBank
    pushTx({
      walletId: 'w_dummy_seabank',
      pocketId: '',
      merchantName: 'SeaBank Savings Interest',
      category: 'Interest',
      type: 'income',
      amount: Math.round(315000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(20), 6, 30),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly savings interest',
    });

    // Mandiri Business B2B Freelance / Retainer + Tax
    pushTx({
      walletId: 'w_dummy_mandiri',
      pocketId: '',
      merchantName: 'Product Advisory Retainer',
      category: 'Freelance / Business',
      type: 'income',
      amount: Math.round(68000000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(7), 11, 0),
      paymentMethod: 'Bank Transfer',
      notes: 'Monthly consulting invoice',
    });
    pushTx({
      walletId: 'w_dummy_mandiri',
      pocketId: 'p_dummy_tax',
      merchantName: 'Monthly Tax Remittance',
      category: 'Insurance & Tax',
      type: 'expense',
      amount: Math.round(9500000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(15), 13, 45),
      paymentMethod: 'Virtual Account',
      notes: 'PPh monthly installment',
    });

    // GoPay food delivery (E-Wallet payment method)
    pushTx({
      walletId: 'w_dummy_gopay',
      pocketId: '',
      merchantName: 'GoFood Weekday Lunches',
      category: 'Food & Dining',
      type: 'expense',
      amount: Math.round(920000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(8), 12, 30),
      paymentMethod: 'E-Wallet',
      notes: 'Office lunches',
    });

    // Cash fuel refill (Cash payment method)
    pushTx({
      walletId: 'w_dummy_cash',
      pocketId: '',
      merchantName: 'Pertamina Pertamax Turbo',
      category: 'Vehicle & Fuel',
      type: 'expense',
      amount: Math.round(460000 * scale),
      currency: 'IDR',
      timestamp: makeLocalIso(year, month, safeDay(17), 17, 15),
      paymentMethod: 'Cash',
      notes: 'Full tank fuel refill',
    });

    // Payday cycle boundary verification entries (23rd & 24th of previous month)
    if (offset === -1) {
      pushTx({
        walletId: 'w_dummy_gopay',
        pocketId: '',
        merchantName: 'Payday Eve Dinner (23rd)',
        category: 'Food & Dining',
        type: 'expense',
        amount: 215000,
        currency: 'IDR',
        timestamp: makeLocalIso(year, month, 23, 19, 30),
        paymentMethod: 'QRIS',
        notes: 'Payday boundary check: 23rd',
      });
      pushTx({
        walletId: 'w_dummy_bca',
        pocketId: '',
        merchantName: 'Payday Grocery Run (24th)',
        category: 'Shopping',
        type: 'expense',
        amount: 640000,
        currency: 'IDR',
        timestamp: makeLocalIso(year, month, 24, 15, 0),
        paymentMethod: 'Debit Card',
        notes: 'Payday boundary check: 24th',
      });
    }
  }

  // =========================================================================
  // 6. HIGH-VALUE & BILLION-SCALE STRESS-TEST TRANSACTIONS
  // =========================================================================
  const curr = getMonthPair(now, 0);
  const m1 = getMonthPair(now, -1);
  const m2 = getMonthPair(now, -2);
  const m3 = getMonthPair(now, -3);
  const dCurr = (d: number) => Math.min(d, Math.max(1, currentDay));

  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Commercial Shophouse Sale',
    category: 'Investments',
    type: 'income',
    amount: 1650000000, // Rp 1.65B
    currency: 'IDR',
    timestamp: makeLocalIso(m2.year, m2.month, 14, 11, 0),
    paymentMethod: 'Bank Transfer',
    notes: 'Notary closing settlement',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_kpr',
    merchantName: 'New Residence Down Payment',
    category: 'Housing & KPR',
    type: 'expense',
    amount: 1150000000, // Rp 1.15B
    currency: 'IDR',
    timestamp: makeLocalIso(m2.year, m2.month, 18, 14, 30),
    paymentMethod: 'Bank Transfer',
    notes: 'Primary residence down payment',
  });
  pushTx({
    walletId: 'w_dummy_mandiri',
    pocketId: '',
    merchantName: 'Nusantara Annual Contract',
    category: 'Freelance / Business',
    type: 'income',
    amount: 420000000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(3), 10, 15),
    paymentMethod: 'Bank Transfer',
    notes: 'Annual enterprise milestone',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_emerg',
    merchantName: 'BBCA Dividend & SBN Coupon',
    category: 'Investments',
    type: 'income',
    amount: 185000000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(4), 9, 45),
    paymentMethod: 'Bank Transfer',
    notes: 'Annual equity dividend and bond coupon',
  });
  pushTx({
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Home Interior Renovation',
    category: 'Housing & KPR',
    type: 'expense',
    amount: 145000000,
    currency: 'IDR',
    timestamp: makeLocalIso(m3.year, m3.month, 21, 15, 10),
    paymentMethod: 'Bank Transfer',
    notes: 'Final interior contractor invoice',
  });

  // =========================================================================
  // 7. CURRENT-MONTH COMPLETE CATEGORY COVERAGE (ALL 18 Expense + ALL 8 Income)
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
    // Micro-to-medium BCA & flagship accounts
    { walletId: 'w_dummy_bca', merchantName: 'Minimarket Parking', category: 'Vehicle & Fuel', type: 'expense', amount: 7500, day: 1, hour: 8, minute: 45, method: 'QRIS', notes: 'Quick errand parking' },
    { walletId: 'w_dummy_krom', merchantName: 'Kopi Kenangan Iced Latte', category: 'Coffee & Snacks', type: 'expense', amount: 32000, day: 1, hour: 15, minute: 10, method: 'QRIS', notes: 'Afternoon coffee' },
    { walletId: 'w_dummy_bca', merchantName: 'Airport Taxi & KRL', category: 'Transport', type: 'expense', amount: 145000, day: 2, hour: 17, minute: 30, method: 'QRIS', notes: 'Airport commute' },
    { walletId: 'w_dummy_blu', merchantName: 'Bakmi GM Express Lunch', category: 'Food & Dining', type: 'expense', amount: 89000, day: 2, hour: 12, minute: 20, method: 'QRIS', notes: 'Quick lunch' },
    { walletId: 'w_dummy_jago', pocketId: 'p_dummy_jago_subs', merchantName: 'YouTube Family Plan', category: 'Subscriptions', type: 'expense', amount: 139000, day: 3, hour: 9, minute: 15, method: 'Debit Card', notes: 'Monthly renewal' },
    { walletId: 'w_dummy_blu', pocketId: 'p_dummy_blu_bills', merchantName: 'Biznet Fiber 250Mbps', category: 'Bills & Utilities', type: 'expense', amount: 575000, day: 4, hour: 13, minute: 0, method: 'Virtual Account', notes: 'Home fiber internet' },
    { walletId: 'w_dummy_jago', pocketId: 'p_dummy_jago_health', merchantName: 'Guardian Pharmacy & Vitamins', category: 'Health & Medical', type: 'expense', amount: 342500, day: 5, hour: 16, minute: 25, method: 'Debit Card', notes: 'Daily supplements' },
    { walletId: 'w_dummy_cc', merchantName: 'Fitness First Platinum', category: 'Fitness & Gym', type: 'expense', amount: 980000, day: 6, hour: 7, minute: 30, method: 'Credit Card', notes: 'Monthly gym membership' },
    { walletId: 'w_dummy_bca', merchantName: 'Sushi Tei Weekend Dinner', category: 'Food & Dining', type: 'expense', amount: 645000, day: 7, hour: 19, minute: 45, method: 'Debit Card', notes: 'Family dinner' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_personal', merchantName: 'Dental Scaling & Checkup', category: 'Health & Medical', type: 'expense', amount: 1250000, day: 8, hour: 11, minute: 15, method: 'Debit Card', notes: 'Semi-annual checkup' },
    { walletId: 'w_dummy_blu', pocketId: 'p_dummy_blu_travel', merchantName: 'Garuda Indonesia JKT-DPS', category: 'Travel', type: 'expense', amount: 4650000, day: 9, hour: 14, minute: 50, method: 'Virtual Account', notes: 'Round-trip Bali tickets' },
    { walletId: 'w_dummy_cc', merchantName: 'Coursera & Design Books', category: 'Education', type: 'expense', amount: 1450000, day: 10, hour: 15, minute: 20, method: 'Credit Card', notes: 'Annual learning pass' },
    { walletId: 'w_dummy_bca', merchantName: 'Quarterly Performance Bonus', category: 'Bonus', type: 'income', amount: 24500000, day: 11, hour: 10, minute: 20, method: 'Bank Transfer', notes: 'Q4 KPI bonus' },
    { walletId: 'w_dummy_ovo', merchantName: 'XXI IMAX & Popcorn', category: 'Entertainment', type: 'expense', amount: 285000, day: 12, hour: 20, minute: 15, method: 'E-Wallet', notes: 'Weekend movie night' },
    { walletId: 'w_dummy_bca', merchantName: 'Car Periodic Maintenance', category: 'Vehicle & Fuel', type: 'expense', amount: 3450000, day: 14, hour: 10, minute: 40, method: 'Debit Card', notes: 'Oil change and brake pads' },
    { walletId: 'w_dummy_bca', merchantName: 'Monthly Family Support', category: 'Family', type: 'expense', amount: 12000000, day: 15, hour: 13, minute: 15, method: 'Bank Transfer', notes: 'Household monthly transfer' },
    { walletId: 'w_dummy_dana', merchantName: 'Education Charity Donation', category: 'Charity & Gifts', type: 'expense', amount: 2500000, day: 15, hour: 15, minute: 30, method: 'E-Wallet', notes: 'Student scholarship fund' },
    { walletId: 'w_dummy_bni', merchantName: 'Monthly Family Allowance', category: 'Allowance', type: 'income', amount: 3500000, day: 16, hour: 9, minute: 0, method: 'Bank Transfer', notes: 'Shared household contribution' },
    { walletId: 'w_dummy_cc', merchantName: 'Credit Card Cashback Rebate', category: 'Gift', type: 'income', amount: 475000, day: 16, hour: 9, minute: 25, method: 'Credit Card', notes: 'Monthly statement rebate' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_personal', merchantName: 'Laundry & Dry Cleaning', category: 'Personal', type: 'expense', amount: 195000, day: 17, hour: 17, minute: 0, method: 'QRIS', notes: 'Suits and bedding' },
    { walletId: 'w_dummy_bca', merchantName: 'Ergonomic Office Chair', category: 'Shopping', type: 'expense', amount: 7850000, day: 18, hour: 16, minute: 15, method: 'Bank Transfer', notes: 'Home desk upgrade' },
    { walletId: 'w_dummy_bca', pocketId: 'p_dummy_emerg', merchantName: 'SBN Monthly Coupon Payout', category: 'Investments', type: 'income', amount: 4850000, day: 19, hour: 8, minute: 30, method: 'Bank Transfer', notes: 'ORI026 monthly coupon' },
    { walletId: 'w_dummy_bca', merchantName: 'Miscellaneous Stamp Duty', category: 'Others', type: 'expense', amount: 45000, day: 19, hour: 14, minute: 10, method: 'QRIS', notes: 'Document e-meterai' },
    { walletId: 'w_dummy_blu', merchantName: 'Balance Adjustment', category: 'Others', type: 'income', amount: 125000, day: 20, hour: 10, minute: 5, method: 'Bank Transfer', notes: 'Reconciled bank statement rounding' },
    { walletId: 'w_dummy_pegadaian', merchantName: 'Gold Savings Monthly Top-Up', category: 'Investments', type: 'income', amount: 2500000, day: 12, hour: 10, minute: 0, method: 'Bank Transfer', notes: 'Recurring 1.5g gold savings' },
    // Commute & E-Money smart contextual icons (Flazz, e-Money, TapCash)
    { walletId: 'w_dummy_flazz', merchantName: 'KRL Commuter Line', category: 'Transport', type: 'expense', amount: 5000, day: 16, hour: 7, minute: 45, method: 'E-Money', notes: 'Morning station tap-in' },
    { walletId: 'w_dummy_emoney', merchantName: 'MRT Jakarta', category: 'Transport', type: 'expense', amount: 8000, day: 16, hour: 8, minute: 25, method: 'E-Money', notes: 'Lebak Bulus to Dukuh Atas' },
    { walletId: 'w_dummy_tapcash', merchantName: 'Station Motorcycle Parking', category: 'Transport', type: 'expense', amount: 4000, day: 16, hour: 18, minute: 10, method: 'E-Money', notes: 'Daily station parking' },
    // Prior-month extras on BCA Primary to push pagination past 50 items
    { walletId: 'w_dummy_bca', merchantName: 'Annual Health Insurance', category: 'Insurance & Tax', type: 'expense', amount: 16800000, day: 22, hour: 10, minute: 10, method: 'Bank Transfer', notes: 'Allianz family policy', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'Community Education Grant', category: 'Charity & Gifts', type: 'expense', amount: 5500000, day: 15, hour: 11, minute: 30, method: 'Bank Transfer', notes: 'Annual charity pledge', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'Hotel Mulia Staycation', category: 'Travel', type: 'expense', amount: 9800000, day: 11, hour: 15, minute: 0, method: 'Debit Card', notes: 'Weekend family stay', monthTarget: m1 },
    { walletId: 'w_dummy_bca', merchantName: 'Indomaret Point', category: 'Shopping', type: 'expense', amount: 78500, day: 15, hour: 17, minute: 40, method: 'Debit Card', notes: 'Household toiletries', monthTarget: m1 },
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
  // 8. ITEMIZED RECEIPTS (transactionItems + taxAmount + discountAmount)
  // =========================================================================
  pushTx({
    id: 'tx_dummy_receipt_grocery',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Ranch Market Weekly Groceries',
    category: 'Food & Dining',
    type: 'expense',
    amount: 462000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(13), 18, 20),
    paymentMethod: 'Debit Card',
    notes: 'Scanned supermarket receipt',
    taxAmount: 47000,
    discountAmount: 25000,
  });
  transactionItems.push(
    {
      id: 'item_dummy_g1',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Norwegian Salmon Fillet 500g',
      quantity: 1,
      unitPrice: 185000,
      totalPrice: 185000,
      category: 'Food & Dining',
    },
    {
      id: 'item_dummy_g2',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Organic Milk 1L',
      quantity: 2,
      unitPrice: 42500,
      totalPrice: 85000,
      category: 'Food & Dining',
    },
    {
      id: 'item_dummy_g3',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Avocado & Mixed Greens',
      quantity: 1,
      unitPrice: 95000,
      totalPrice: 95000,
      category: 'Food & Dining',
    },
    {
      id: 'item_dummy_g4',
      transactionId: 'tx_dummy_receipt_grocery',
      name: 'Artisan Sourdough Loaf',
      quantity: 1,
      unitPrice: 75000,
      totalPrice: 75000,
      category: 'Coffee & Snacks',
    }
  );

  pushTx({
    id: 'tx_dummy_receipt_cafe',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Starbucks Reserve',
    category: 'Coffee & Snacks',
    type: 'expense',
    amount: 181500,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(14), 14, 15),
    paymentMethod: 'QRIS',
    notes: 'Client coffee catch-up',
    taxAmount: 16500,
    discountAmount: 0,
  });
  transactionItems.push(
    {
      id: 'item_dummy_c1',
      transactionId: 'tx_dummy_receipt_cafe',
      name: 'Iced Oatmilk Latte Grande',
      quantity: 2,
      unitPrice: 62000,
      totalPrice: 124000,
      category: 'Coffee & Snacks',
    },
    {
      id: 'item_dummy_c2',
      transactionId: 'tx_dummy_receipt_cafe',
      name: 'Butter Croissant',
      quantity: 1,
      unitPrice: 41000,
      totalPrice: 41000,
      category: 'Coffee & Snacks',
    }
  );

  // =========================================================================
  // 9. TRANSFERS (Same-Account Pocket, Cross-Account Main, Cross-Account Pocket)
  // =========================================================================
  const pocketTrTs = makeLocalIso(curr.year, curr.month, dCurr(14), 12, 40);
  pushTx({
    id: 'tx_dummy_tr_p_out',
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_personal',
    merchantName: 'BCA Primary: Personal Care to Gold Reserve',
    category: 'Transfer',
    type: 'expense',
    amount: 5000000,
    currency: 'IDR',
    timestamp: pocketTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly gold reserve allocation',
    transferPairId: 'tx_dummy_tr_p_in',
  });
  pushTx({
    id: 'tx_dummy_tr_p_in',
    walletId: 'w_dummy_bca',
    pocketId: 'p_dummy_gold',
    merchantName: 'BCA Primary: Personal Care to Gold Reserve',
    category: 'Transfer',
    type: 'income',
    amount: 5000000,
    currency: 'IDR',
    timestamp: pocketTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly gold reserve allocation',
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
    amount: 3000000,
    currency: 'IDR',
    timestamp: bankTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly e-wallet top-up',
    transferPairId: 'tx_dummy_tr_w_in',
  });
  pushTx({
    id: 'tx_dummy_tr_w_in',
    walletId: 'w_dummy_gopay',
    pocketId: '',
    merchantName: 'BCA Primary to GoPay',
    category: 'Transfer',
    type: 'income',
    amount: 3000000,
    currency: 'IDR',
    timestamp: bankTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly e-wallet top-up',
    transferPairId: 'tx_dummy_tr_w_out',
  });

  const bluTrTs = makeLocalIso(curr.year, curr.month, dCurr(10), 11, 20);
  pushTx({
    id: 'tx_dummy_tr_blu_out',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BCA Primary to bluAccount (Japan Trip)',
    category: 'Transfer',
    type: 'expense',
    amount: 4500000,
    currency: 'IDR',
    timestamp: bluTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly Japan trip savings',
    transferPairId: 'tx_dummy_tr_blu_in',
  });
  pushTx({
    id: 'tx_dummy_tr_blu_in',
    walletId: 'w_dummy_blu',
    pocketId: 'p_dummy_blu_travel',
    merchantName: 'BCA Primary to bluAccount (Japan Trip)',
    category: 'Transfer',
    type: 'income',
    amount: 4500000,
    currency: 'IDR',
    timestamp: bluTrTs,
    paymentMethod: 'Transfer',
    notes: 'Monthly Japan trip savings',
    transferPairId: 'tx_dummy_tr_blu_out',
  });

  // =========================================================================
  // 10. LENT & BORROWED — ALL 3 Lent States (Unsettled, Partial, Settled) + Borrowed
  // =========================================================================
  // 10a. Partial Lent Receivable + 1 Child Repayment
  pushTx({
    id: 'tx_dummy_lent_parent',
    walletId: 'w_dummy_gopay',
    pocketId: '',
    merchantName: 'Team Dinner Split',
    category: 'Food & Dining',
    type: 'expense',
    amount: 1450000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(8), 21, 0),
    paymentMethod: 'QRIS',
    notes: 'Covered team dinner bill for Budi',
    isLent: true,
    lentTo: 'Budi',
    lentRepaidAmount: 550000,
    lentStatus: 'partial',
  });
  pushTx({
    id: 'tx_dummy_lent_repay_1',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Repayment from Budi',
    category: 'Others',
    type: 'income',
    amount: 550000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(13), 10, 30),
    paymentMethod: 'Bank Transfer',
    notes: 'First partial repayment',
    lentParentTxId: 'tx_dummy_lent_parent',
  });

  // 10b. Unsettled Lent Receivable
  pushTx({
    id: 'tx_dummy_lent_unsettled',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Concert Ticket Advance',
    category: 'Entertainment',
    type: 'expense',
    amount: 850000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(15), 11, 10),
    paymentMethod: 'Virtual Account',
    notes: 'Booked ticket for Rina',
    isLent: true,
    lentTo: 'Rina',
    lentRepaidAmount: 0,
    lentStatus: 'unsettled',
  });

  // 10c. Settled Lent Receivable + Full Repayment
  pushTx({
    id: 'tx_dummy_lent_settled',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Weekend Villa Split',
    category: 'Travel',
    type: 'expense',
    amount: 1200000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(5), 16, 40),
    paymentMethod: 'Bank Transfer',
    notes: 'Shared villa deposit with Dimas',
    isLent: true,
    lentTo: 'Dimas',
    lentRepaidAmount: 1200000,
    lentStatus: 'settled',
  });
  pushTx({
    id: 'tx_dummy_lent_settled_repay',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'Repayment from Dimas',
    category: 'Others',
    type: 'income',
    amount: 1200000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(9), 18, 5),
    paymentMethod: 'Bank Transfer',
    notes: 'Settled in full',
    lentParentTxId: 'tx_dummy_lent_settled',
  });

  // 10d. Borrowed (Payable) — Income tagged with isLent: true
  pushTx({
    id: 'tx_dummy_borrowed_parent',
    walletId: 'w_dummy_blu',
    pocketId: '',
    merchantName: 'Shared Camera Rental Deposit',
    category: 'Others',
    type: 'income',
    amount: 2000000,
    currency: 'IDR',
    timestamp: makeLocalIso(curr.year, curr.month, dCurr(11), 13, 0),
    paymentMethod: 'Bank Transfer',
    notes: 'Temporary advance from Andi',
    isLent: true,
    lentTo: 'Andi',
    lentRepaidAmount: 0,
    lentStatus: 'unsettled',
  });

  // =========================================================================
  // 11. ARCHIVED DELETED-ACCOUNT CASES (Expense, Income, Transfers)
  // =========================================================================
  const decYear = curr.month === 12 ? curr.year : curr.year - 1;
  const decDay = (d: number) => (curr.month === 12 ? dCurr(d) : d);

  pushTx({
    id: 'tx_dummy_del_exp',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'OVO Legacy',
    pocketId: '',
    merchantName: 'GrabFood Late Supper',
    category: 'Food & Dining',
    type: 'expense',
    amount: 135000,
    currency: 'IDR',
    timestamp: makeLocalIso(decYear, 12, decDay(6), 19, 45),
    paymentMethod: 'E-Wallet',
    notes: 'Archived expense from closed account',
  });
  pushTx({
    id: 'tx_dummy_del_inc',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'OVO Legacy',
    pocketId: '',
    merchantName: 'Tokopedia Cashback Refund',
    category: 'Gift',
    type: 'income',
    amount: 275000,
    currency: 'IDR',
    timestamp: makeLocalIso(decYear, 12, decDay(5), 11, 20),
    paymentMethod: 'E-Wallet',
    notes: 'Archived cashback from closed account',
  });

  const delTr1Ts = makeLocalIso(decYear, 12, decDay(7), 14, 30);
  pushTx({
    id: 'tx_dummy_del_tr1_out',
    walletId: 'w_dummy_deleted_ovo',
    deletedWalletName: 'OVO Legacy',
    pocketId: '',
    merchantName: 'OVO Legacy to BCA Primary',
    category: 'Transfer',
    type: 'expense',
    amount: 1250000,
    currency: 'IDR',
    timestamp: delTr1Ts,
    paymentMethod: 'Transfer',
    notes: 'Final sweep before closing OVO Legacy',
    transferPairId: 'tx_dummy_del_tr1_in',
  });
  pushTx({
    id: 'tx_dummy_del_tr1_in',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'OVO Legacy to BCA Primary',
    category: 'Transfer',
    type: 'income',
    amount: 1250000,
    currency: 'IDR',
    timestamp: delTr1Ts,
    paymentMethod: 'Transfer',
    notes: 'Final sweep before closing OVO Legacy',
    transferPairId: 'tx_dummy_del_tr1_out',
    pairedDeletedWalletName: 'OVO Legacy',
  });

  const delTr2Ts = makeLocalIso(decYear, 12, decDay(4), 16, 10);
  pushTx({
    id: 'tx_dummy_del_tr2_out',
    walletId: 'w_dummy_bca',
    pocketId: '',
    merchantName: 'BCA Primary to BNI Legacy',
    category: 'Transfer',
    type: 'expense',
    amount: 2500000,
    currency: 'IDR',
    timestamp: delTr2Ts,
    paymentMethod: 'Transfer',
    notes: 'Transfer prior to closing BNI Legacy',
    transferPairId: 'tx_dummy_del_tr2_in',
    pairedDeletedWalletName: 'BNI Legacy',
  });
  pushTx({
    id: 'tx_dummy_del_tr2_in',
    walletId: 'w_dummy_deleted_bni',
    deletedWalletName: 'BNI Legacy',
    pocketId: '',
    merchantName: 'BCA Primary to BNI Legacy',
    category: 'Transfer',
    type: 'income',
    amount: 2500000,
    currency: 'IDR',
    timestamp: delTr2Ts,
    paymentMethod: 'Transfer',
    notes: 'Transfer prior to closing BNI Legacy',
    transferPairId: 'tx_dummy_del_tr2_out',
  });

  // =========================================================================
  // 12. BUDGETS, ALLOCATION PLANS & DAILY ROUTINES
  // =========================================================================
  const prev = getMonthPair(now, -1);
  const sampleCatBudgetsIdr = {
    'Housing & KPR': 22000000,
    'Food & Dining': 5500000,
    Family: 12500000,
    Shopping: 10000000,
    'Bills & Utilities': 3000000,
    Personal: 2500000,
    Travel: 8000000,
    'Vehicle & Fuel': 4500000,
    Subscriptions: 750000,
  };
  const totalBudgetIdr = Object.values(sampleCatBudgetsIdr).reduce((a, b) => a + b, 0);

  const sampleAllocationPlansIdr = [
    {
      id: 'plan_dummy_payday',
      title: 'Monthly Payday Split',
      currency: 'IDR',
      items: [
        { id: 'pi_1', label: 'Home Mortgage', amount: 19500000 },
        { id: 'pi_2', label: 'Emergency Fund', amount: 10000000 },
        { id: 'pi_3', label: 'Gold Reserve', amount: 5000000 },
        { id: 'pi_4', label: 'Monthly Bills', amount: 3500000 },
      ],
      createdAt: nowIso,
    },
    {
      id: 'plan_dummy_bonus',
      title: 'Bonus & Tax Allocation',
      currency: 'IDR',
      items: [
        { id: 'pi_5', label: 'Tax Reserve', amount: 15000000 },
        { id: 'pi_6', label: 'Japan Trip', amount: 6500000 },
        { id: 'pi_7', label: 'Medical Buffer', amount: 3000000 },
      ],
      createdAt: nowIso,
    },
  ];

  const sampleRoutines = [
    {
      id: 'routine_dummy_commute',
      name: 'Work Commute',
      icon: 'mci:train',
      activeDays: [1, 2, 3, 4, 5],
      items: [
        {
          id: 'ri_dummy_krl',
          merchantName: 'KRL Commuter Line',
          amount: 5000,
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
          amount: 8000,
          type: 'expense' as const,
          category: 'Transport',
          walletId: 'w_dummy_emoney',
          pocketId: '',
          paymentMethod: 'E-Money',
          notes: 'Dukuh Atas commute',
        },
        {
          id: 'ri_dummy_parkir',
          merchantName: 'Station Parking',
          amount: 4000,
          type: 'expense' as const,
          category: 'Transport',
          walletId: 'w_dummy_tapcash',
          pocketId: '',
          paymentMethod: 'E-Money',
          notes: 'Daily parking fee',
        },
      ],
      createdAt: nowIso,
    },
    {
      id: 'routine_dummy_daily_fuel',
      name: 'Coffee & Office Lunch',
      icon: 'Coffee',
      activeDays: [1, 2, 3, 4, 5],
      lastLoggedDate: todayYmd, // Showcases "Done today" state immediately on Home
      items: [
        {
          id: 'ri_dummy_coffee',
          merchantName: 'Kopi Kenangan',
          amount: 28000,
          type: 'expense' as const,
          category: 'Coffee & Snacks',
          walletId: 'w_dummy_gopay',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Morning iced coffee',
        },
        {
          id: 'ri_dummy_lunch',
          merchantName: 'Office Canteen Lunch',
          amount: 45000,
          type: 'expense' as const,
          category: 'Food & Dining',
          walletId: 'w_dummy_blu',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Weekday lunch',
        },
      ],
      createdAt: nowIso,
    },
    {
      id: 'routine_dummy_mixed',
      name: 'Weekly Yield & Tithe',
      icon: 'Repeat',
      activeDays: [5],
      items: [
        {
          id: 'ri_dummy_yield',
          merchantName: 'SeaBank Weekly Interest',
          amount: 85000,
          type: 'income' as const,
          category: 'Interest',
          walletId: 'w_dummy_seabank',
          pocketId: '',
          paymentMethod: 'Bank Transfer',
          notes: 'Weekly savings yield',
        },
        {
          id: 'ri_dummy_charity',
          merchantName: 'Friday Charity Box',
          amount: 50000,
          type: 'expense' as const,
          category: 'Charity & Gifts',
          walletId: 'w_dummy_jago',
          pocketId: '',
          paymentMethod: 'QRIS',
          notes: 'Weekly donation',
        },
      ],
      createdAt: nowIso,
    },
  ];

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
  };

  return JSON.stringify(payload);
}
