import * as SQLite from 'expo-sqlite';
import {
  BillingCycleConfig,
  DEFAULT_BILLING_CYCLE,
  normalizeBillingCycleConfig,
} from '../utils/billingCycle';
import {
  deleteReceiptImageIfLocal,
  clearAllReceiptImages,
  sanitizeLocalReceiptUri,
} from '../utils/receiptStorage';

export type CategoryBudgetsMap = Record<string, number>;

export type CurrencyType = 'IDR' | 'USD';
export type TransactionType = 'expense' | 'income';
export type AccountType =
  | 'Bank'
  | 'E-Wallet'
  | 'Cash'
  | 'Investment'
  | 'Credit Card'
  | 'E-Money'
  | 'bank'
  | 'cash'
  | 'ewallet'
  | 'investment';

export interface Wallet {
  id: string;
  name: string;
  type: AccountType | string;
  balance: number;
  currency: CurrencyType;
  color: string;
  accountNumber?: string;
  sortOrder?: number;
  cardSkin?: string;
}

export interface Pocket {
  id: string;
  walletId: string;
  name: string;
  balance: number;
  targetAmount: number;
  icon: string;
  color: string;
}

export type InvestmentAssetType =
  | 'gold'
  | 'mutual_fund'
  | 'bonds'
  | 'stocks'
  | 'deposit'
  | 'crypto'
  | 'fx'
  | 'other';

export type DepositRolloverMode = 'non_aro' | 'aro' | 'aro_plus';

export interface InvestmentAsset {
  id: string;
  name: string;
  type: InvestmentAssetType;
  platform?: string;
  currency: CurrencyType;
  quantity?: number;
  unitLabel?: string;
  costBasis: number;
  currentValue: number;
  linkedWalletId?: string;
  notes?: string;
  updatedAt: string;
  /** Time Deposit fields (only populated when type === 'deposit') */
  interestRate?: number;
  taxRate?: number;
  startDate?: string;
  maturityDate?: string;
  tenorDays?: number;
  rolloverMode?: DepositRolloverMode;
}

export type InvestmentSnapshotSource = 'initial' | 'update' | 'buy' | 'sell' | 'fx_refresh';

export interface InvestmentSnapshot {
  id: string;
  assetId: string;
  snapshotDate: string; // YYYY-MM-DD (1 point per calendar day per asset)
  recordedAt: string;
  value: number;
  unitPrice: number;
  quantity: number;
  source: InvestmentSnapshotSource;
}

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isDefault: boolean;
}

export interface TransactionItem {
  id: string;
  transactionId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  category: string;
}

export type LentStatus = 'unsettled' | 'partial' | 'settled';

export interface Transaction {
  id: string;
  walletId: string;
  pocketId?: string;
  merchantName: string;
  category: string;
  type: TransactionType;
  amount: number;
  currency: CurrencyType;
  taxAmount: number;
  discountAmount: number;
  timestamp: string;
  paymentMethod: string;
  notes?: string;
  imageUri?: string;
  transferPairId?: string;
  exchangeRate?: number;
  isLent?: boolean;
  lentTo?: string;
  lentRepaidAmount?: number;
  lentStatus?: LentStatus;
  lentParentTxId?: string;
  investmentAssetId?: string;
  investmentAction?: 'buy' | 'sell';
  deletedWalletName?: string;
  deletedPocketName?: string;
  pairedDeletedWalletName?: string;
  pairedPocketId?: string;
  pairedDeletedPocketName?: string;
  items?: TransactionItem[];
}

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

/**
 * Serializes all SQLite write operations and transactions on the shared connection.
 * Per expo-sqlite docs, `withTransactionAsync` is not exclusive across concurrent JS async tasks,
 * while `withExclusiveTransactionAsync` opens a separate connection without `PRAGMA foreign_keys = ON`.
 * Funneling all writes through this FIFO mutex guarantees atomic transaction isolation while keeping
 * foreign-key enforcement intact on the main connection.
 */
async function runSerializedWrite<T>(task: () => Promise<T>): Promise<T> {
  const previous = writeQueue;
  let release!: () => void;
  writeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await task();
  } finally {
    release();
  }
}

async function withSerializedTransaction<T>(
  db: SQLite.SQLiteDatabase,
  task: () => Promise<T>
): Promise<T> {
  return runSerializedWrite(async () => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task();
    });
    return result;
  });
}

// Typed domain error so the UI can render a friendly, formatted message
export class InsufficientFundsError extends Error {
  scope: 'account' | 'pocket' | 'allocate' | 'release' | 'transfer';
  available: number;

  constructor(
    scope: 'account' | 'pocket' | 'allocate' | 'release' | 'transfer',
    available: number,
    message: string
  ) {
    super(message);
    this.name = 'InsufficientFundsError';
    this.scope = scope;
    this.available = available;
  }
}

// Ensure column exists on existing SQLite tables for smooth upgrades
async function ensureColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  try {
    const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (cols.length > 0 && !cols.some((c) => c.name.toLowerCase() === column.toLowerCase())) {
      await db.runAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  } catch {
    // Column already exists or table not ready, safely ignore
  }
}

const DEFAULT_CATEGORIES: {
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
}[] = [
  // Expense (18 — symmetrical 6x3 grid)
  { name: 'Food & Dining', type: 'expense', icon: 'Utensils', color: '#CC785C' },
  { name: 'Coffee & Snacks', type: 'expense', icon: 'Coffee', color: '#D97706' },
  { name: 'Transport', type: 'expense', icon: 'Route', color: '#0284C7' },
  { name: 'Vehicle & Fuel', type: 'expense', icon: 'Fuel', color: '#EF4444' },
  { name: 'Shopping', type: 'expense', icon: 'ShoppingCart', color: '#EC4899' },
  { name: 'Housing & KPR', type: 'expense', icon: 'mci:home-percent-outline', color: '#0EA5E9' },
  { name: 'Bills & Utilities', type: 'expense', icon: 'Zap', color: '#C64545' },
  { name: 'Subscriptions', type: 'expense', icon: 'Film', color: '#6366F1' },
  { name: 'Health & Medical', type: 'expense', icon: 'HeartPulse', color: '#06B6D4' },
  { name: 'Fitness & Gym', type: 'expense', icon: 'Dumbbell', color: '#F97316' },
  { name: 'Personal', type: 'expense', icon: 'mci:account-heart-outline', color: '#A855F7' },
  { name: 'Family', type: 'expense', icon: 'mci:human-male-female-child', color: '#E11D48' },
  { name: 'Charity & Gifts', type: 'expense', icon: 'mci:hand-heart-outline', color: '#14B8A6' },
  { name: 'Entertainment', type: 'expense', icon: 'Gamepad2', color: '#8B5CF6' },
  { name: 'Travel', type: 'expense', icon: 'Plane', color: '#F59E0B' },
  { name: 'Education', type: 'expense', icon: 'GraduationCap', color: '#3B82F6' },
  { name: 'Insurance & Tax', type: 'expense', icon: 'mci:scale-balance', color: '#10B981' },
  { name: 'Others', type: 'expense', icon: 'CircleEllipsis', color: '#78716C' },

  // Income (8)
  { name: 'Salary', type: 'income', icon: 'DollarSign', color: '#059669' },
  { name: 'Freelance / Business', type: 'income', icon: 'Briefcase', color: '#0EA5E9' },
  { name: 'Bonus', type: 'income', icon: 'Award', color: '#F59E0B' },
  { name: 'Investments', type: 'income', icon: 'TrendingUp', color: '#0284C7' },
  { name: 'Interest', type: 'income', icon: 'Percent', color: '#14B8A6' },
  { name: 'Allowance', type: 'income', icon: 'HandCoins', color: '#10B981' },
  { name: 'Gift', type: 'income', icon: 'Gift', color: '#EC4899' },
  { name: 'Others', type: 'income', icon: 'CircleEllipsis', color: '#059669' },
];

const LEGACY_EXPENSE_CATEGORY_MAP: Record<string, string> = {
  'food & beverages': 'Food & Dining',
  snacks: 'Coffee & Snacks',
  snack: 'Coffee & Snacks',
  'housing / rent': 'Housing & KPR',
  'home services': 'Housing & KPR',
  furnishings: 'Housing & KPR',
  furnisings: 'Housing & KPR',
  fuel: 'Vehicle & Fuel',
  parking: 'Vehicle & Fuel',
  'vehicle services': 'Vehicle & Fuel',
  'internet & phone': 'Bills & Utilities',
  bills: 'Bills & Utilities',
  'cloud & storage': 'Subscriptions',
  insurance: 'Insurance & Tax',
  'public services': 'Insurance & Tax',
  social: 'Entertainment',
};

// Remove legacy system 'Transfer' tag from selectable categories; internal transfers
// use executeTransferFunds() directly and are excluded from transaction categories.
async function removeSystemTransferCategory(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.runAsync(
    "DELETE FROM categories WHERE id = 'cat_t_transfer' OR (is_default = 1 AND LOWER(TRIM(name)) = 'transfer')"
  );
}

export function isReservedTransferCategory(name?: string): boolean {
  return (name || '').trim().toLowerCase() === 'transfer';
}

export function isTransferTransaction(tx: {
  category?: string;
  paymentMethod?: string;
  transferPairId?: string | null;
}): boolean {
  return (
    Boolean(tx.transferPairId) ||
    isReservedTransferCategory(tx.category) ||
    (tx.paymentMethod || '').trim().toLowerCase() === 'transfer'
  );
}

export function filterSelectableCategories(
  categories: Category[],
  type: TransactionType
): Category[] {
  return categories.filter((c) => c.type === type && !isReservedTransferCategory(c.name));
}

async function migrateCategoryIcons(db: SQLite.SQLiteDatabase): Promise<void> {
  try {
    await db.runAsync(
      `UPDATE categories
       SET icon = 'ShoppingCart'
       WHERE LOWER(TRIM(name)) = 'shopping' AND (icon = 'ShoppingBag' OR icon = 'Gift' OR icon = 'HelpCircle')`
    );
    await db.runAsync(
      `UPDATE categories
       SET icon = 'mci:account-heart-outline'
       WHERE LOWER(TRIM(name)) = 'personal' AND is_default = 1 AND icon = 'User'`
    );
    await db.runAsync(
      `UPDATE categories
       SET icon = 'mci:home-percent-outline'
       WHERE LOWER(TRIM(name)) = 'housing & kpr' AND is_default = 1 AND (icon = 'Home' OR icon = 'HelpCircle')`
    );
    // One-time neutral Transport icon upgrade ('Car' -> 'Route') so non-car commuters are represented fairly,
    // without overriding later manual icon customizations.
    const transportNeutralDone = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'transport_icon_neutral_v1'"
    );
    if (!transportNeutralDone || transportNeutralDone.value !== '1') {
      await db.runAsync(
        "UPDATE categories SET icon = 'Route' WHERE LOWER(TRIM(name)) = 'transport' AND is_default = 1 AND icon = 'Car'"
      );
      await db.runAsync(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('transport_icon_neutral_v1', '1')"
      );
    }
    // Repair legacy debt repayments saved under non-existent "Bills" category -> "Bills & Utilities"
    await db.runAsync(
      "UPDATE transactions SET category = 'Bills & Utilities' WHERE lent_parent_tx_id IS NOT NULL AND type = 'expense' AND LOWER(TRIM(category)) = 'bills'"
    );
  } catch {
    // Non-critical migration failure caught safely
  }
}

const NEW_V2_DEFAULT_CATEGORY_KEYS = new Set<string>([
  'expense:transport',
  'expense:family',
  'expense:charity & gifts',
  'income:freelance / business',
]);

const MAX_SAFE_SETTING_AMOUNT = 1e14;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeObjectKey(key: string): boolean {
  return Boolean(key) && !UNSAFE_OBJECT_KEYS.has(key);
}

/**
 * One-time migration from legacy v1 default categories (22 expense + 7 income)
 * to the streamlined v2 taxonomy (18 expense + 8 income).
 * Preserves all transactions, receipt items, category budgets, user-created custom categories,
 * and respects any v1 defaults the user intentionally deleted.
 */
async function migrateCategoriesV2(db: SQLite.SQLiteDatabase): Promise<void> {
  try {
    const doneRow = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'categories_v2_migrated'"
    );
    if (doneRow && doneRow.value === '1') return;

    const defaultByKey = new Map<string, (typeof DEFAULT_CATEGORIES)[number]>();
    for (const def of DEFAULT_CATEGORIES) {
      defaultByKey.set(`${def.type}:${def.name.toLowerCase()}`, def);
    }

    const skippedCustomLower = new Set<string>();
    const keysToEnsure = new Set<string>(NEW_V2_DEFAULT_CATEGORY_KEYS);

    // 1. Remap legacy expense category names across transactions, transaction_items, and default categories
    for (const [oldLower, newName] of Object.entries(LEGACY_EXPENSE_CATEGORY_MAP)) {
      // Never strip transactions/budgets from a user-created custom category matching a legacy name
      const customExists = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM categories WHERE is_default = 0 AND LOWER(TRIM(type)) = 'expense' AND LOWER(TRIM(name)) = ?",
        oldLower
      );
      if (customExists) {
        skippedCustomLower.add(oldLower);
        continue;
      }

      const legacyTxRow = await db.getFirstAsync<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM transactions WHERE type = 'expense' AND LOWER(TRIM(category)) = ?",
        oldLower
      );
      const legacyDefaultRow = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM categories WHERE is_default = 1 AND LOWER(TRIM(type)) = 'expense' AND LOWER(TRIM(name)) = ?",
        oldLower
      );

      await db.runAsync(
        "UPDATE transactions SET category = ? WHERE type = 'expense' AND LOWER(TRIM(category)) = ?",
        newName,
        oldLower
      );
      await db.runAsync(
        'UPDATE transaction_items SET category = ? WHERE LOWER(TRIM(category)) = ?',
        newName,
        oldLower
      );

      const targetExists = await db.getFirstAsync<{ id: string }>(
        "SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(type)) = 'expense'",
        newName
      );
      const def = defaultByKey.get(`expense:${newName.toLowerCase()}`);

      if (targetExists) {
        // Remove merged legacy default row (never delete user-created custom categories)
        await db.runAsync(
          "DELETE FROM categories WHERE is_default = 1 AND LOWER(TRIM(type)) = 'expense' AND LOWER(TRIM(name)) = ?",
          oldLower
        );
      } else if (legacyDefaultRow) {
        // Rename the first matching legacy default row in-place so IDs stay tidy
        await db.runAsync(
          'UPDATE categories SET name = ?, icon = ?, color = ? WHERE id = ?',
          newName,
          def?.icon || 'CircleEllipsis',
          def?.color || '#CC785C',
          legacyDefaultRow.id
        );
      } else if ((Number(legacyTxRow?.cnt) || 0) > 0) {
        // Legacy transactions existed even though the old default row was absent: ensure target exists
        keysToEnsure.add(`expense:${newName.toLowerCase()}`);
      }
    }

    // 2. Insert only newly introduced v2 categories (or targets that received remapped transactions)
    //    so previously deleted v1 defaults (e.g. Education, Travel) are never resurrected.
    for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
      const cat = DEFAULT_CATEGORIES[i];
      const catKey = `${cat.type}:${cat.name.toLowerCase()}`;
      if (!keysToEnsure.has(catKey)) continue;

      const existing = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(type)) = LOWER(TRIM(?))',
        cat.name,
        cat.type
      );
      if (!existing) {
        const slug = cat.name.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 16);
        const catId = `cat_${cat.type[0]}_${slug}_${Date.now().toString(36)}_${i}`;
        await db.runAsync(
          `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default)
           VALUES (?, ?, ?, ?, ?, 1)`,
          catId,
          cat.name,
          cat.type,
          cat.icon,
          cat.color
        );
      }
    }

    // 3. Remap and merge any stored category_budgets_* JSON maps in app_settings
    const budgetSettingRows = await db.getAllAsync<{ key: string; value: string }>(
      "SELECT key, value FROM app_settings WHERE key LIKE 'category_budgets_%'"
    );
    for (const row of budgetSettingRows) {
      try {
        const parsed = JSON.parse(row.value) as Record<string, number>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        const nextMap: Record<string, number> = Object.create(null);
        let changed = false;
        for (const [catName, rawLimit] of Object.entries(parsed)) {
          const trimmedCat = catName.trim();
          const limit = Number(rawLimit);
          if (
            !isSafeObjectKey(trimmedCat) ||
            !Number.isFinite(limit) ||
            limit <= 0 ||
            limit > MAX_SAFE_SETTING_AMOUNT
          ) {
            continue;
          }
          const lowerName = trimmedCat.toLowerCase();
          const mapped = skippedCustomLower.has(lowerName)
            ? undefined
            : LEGACY_EXPENSE_CATEGORY_MAP[lowerName];
          const finalKey = mapped || trimmedCat;
          if (!isSafeObjectKey(finalKey)) continue;
          if (mapped && mapped !== trimmedCat) changed = true;
          nextMap[finalKey] = (nextMap[finalKey] || 0) + limit;
        }
        if (changed) {
          await db.runAsync(
            'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
            row.key,
            JSON.stringify(nextMap)
          );
        }
      } catch {
        // Ignore malformed budget JSON
      }
    }

    await db.runAsync(
      "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('categories_v2_migrated', '1')"
    );
  } catch {
    // Non-critical migration failure caught safely
  }
}

function roundForCurrency(amount: number, currency: CurrencyType | string = 'IDR'): number {
  if (!Number.isFinite(amount)) return 0;
  return currency === 'USD' ? Math.round(amount * 100) / 100 : Math.round(amount);
}

interface BalanceDeltaLeg {
  walletId: string;
  pocketId: string;
  delta: number;
}

/**
 * Atomically applies one or more wallet/pocket balance deltas while validating
 * invariants against the FINAL post-batch balances (preventing false rejections
 * during multi-leg edits, transfers, or cascade loan deletions) and rounding
 * stored balances cleanly to currency precision.
 */
async function applyBalanceDeltasBatch(
  db: SQLite.SQLiteDatabase,
  legs: BalanceDeltaLeg[],
  options?: { disallowNegativeWalletIds?: string[] }
): Promise<void> {
  const walletTotals = new Map<string, number>();
  const pocketTotals = new Map<string, { walletId: string; pocketId: string; delta: number }>();
  const walletPocketDeltaSum = new Map<string, number>();

  for (const leg of legs) {
    if (!leg.delta || Math.abs(leg.delta) < 1e-9) continue;
    walletTotals.set(leg.walletId, (walletTotals.get(leg.walletId) || 0) + leg.delta);
    if (leg.pocketId) {
      const key = `${leg.walletId}::${leg.pocketId}`;
      const existing = pocketTotals.get(key);
      if (existing) {
        existing.delta += leg.delta;
      } else {
        pocketTotals.set(key, {
          walletId: leg.walletId,
          pocketId: leg.pocketId,
          delta: leg.delta,
        });
      }
      walletPocketDeltaSum.set(
        leg.walletId,
        (walletPocketDeltaSum.get(leg.walletId) || 0) + leg.delta
      );
    }
  }

  const touchedWalletIds = new Set<string>(walletTotals.keys());
  for (const entry of pocketTotals.values()) {
    touchedWalletIds.add(entry.walletId);
  }
  if (options?.disallowNegativeWalletIds) {
    for (const id of options.disallowNegativeWalletIds) {
      if (id) touchedWalletIds.add(id);
    }
  }
  if (touchedWalletIds.size === 0) return;

  // 1. Load & validate all touched wallets
  const walletMap = new Map<
    string,
    { id: string; name: string; balance: number; currency: CurrencyType }
  >();
  for (const walletId of touchedWalletIds) {
    const wallet = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
      currency: CurrencyType;
    }>(
      'SELECT id, name, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      walletId
    );
    if (!wallet) {
      throw new Error('Selected account no longer exists.');
    }
    walletMap.set(walletId, wallet);
  }

  // 2. Validate & compute final balances for all touched pockets
  const pocketUpdates: { id: string; nextBalance: number }[] = [];
  for (const entry of pocketTotals.values()) {
    const wallet = walletMap.get(entry.walletId)!;
    const pocket = await db.getFirstAsync<{ id: string; name: string; balance: number }>(
      'SELECT id, name, balance FROM pockets WHERE id = ? AND wallet_id = ?',
      entry.pocketId,
      entry.walletId
    );
    if (!pocket) {
      throw new Error('The selected pocket no longer exists.');
    }
    if (entry.delta < -1e-9 && pocket.balance + entry.delta < -0.005) {
      throw new InsufficientFundsError(
        'pocket',
        Math.max(0, roundForCurrency(pocket.balance, wallet.currency)),
        `This pocket ("${pocket.name}") does not have enough funds for this change.`
      );
    }
    if (Math.abs(entry.delta) > 1e-9) {
      const nextPocketBalance = Math.max(
        0,
        roundForCurrency(pocket.balance + entry.delta, wallet.currency)
      );
      pocketUpdates.push({ id: pocket.id, nextBalance: nextPocketBalance });
    }
  }

  // 3. Validate final unallocated Main Balance reserves & optional non-negative wallet constraints
  const disallowNegativeSet = new Set(options?.disallowNegativeWalletIds || []);
  const walletUpdates: { id: string; nextBalance: number }[] = [];

  for (const [walletId, wallet] of walletMap.entries()) {
    const netWalletDelta = walletTotals.get(walletId) || 0;
    const netPocketDelta = walletPocketDeltaSum.get(walletId) || 0;
    const netMainDelta = netWalletDelta - netPocketDelta;

    const allocatedRow = await db.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(balance), 0) AS total FROM pockets WHERE wallet_id = ?',
      walletId
    );
    const currentAllocated = Number(allocatedRow?.total) || 0;
    const nextAllocated = currentAllocated + netPocketDelta;
    const nextWalletBalance = roundForCurrency(wallet.balance + netWalletDelta, wallet.currency);

    // Enforce core invariant `wallet.balance >= sum(pockets)` whenever Main Balance decreases
    // OR pockets increase on a wallet with a negative Main Balance (prevents sum(pockets) > wallet.balance)
    if (
      (netMainDelta < -1e-9 || netPocketDelta > 1e-9) &&
      nextAllocated > 0.005 &&
      nextWalletBalance < nextAllocated - 0.005
    ) {
      const availableMain = Math.max(
        0,
        roundForCurrency(wallet.balance - currentAllocated, wallet.currency)
      );
      throw new InsufficientFundsError(
        'account',
        availableMain,
        netPocketDelta > 1e-9 && wallet.balance < currentAllocated - 0.005
          ? `Settle the negative Main Balance in ${wallet.name} before adding funds into pockets.`
          : 'Insufficient unallocated Main Balance. Funds allocated inside pockets cannot be spent from Main Balance.'
      );
    }

    if (
      disallowNegativeSet.has(walletId) &&
      netWalletDelta < -1e-9 &&
      wallet.balance + netWalletDelta < -0.005
    ) {
      throw new InsufficientFundsError(
        'account',
        Math.max(0, roundForCurrency(wallet.balance, wallet.currency)),
        `Insufficient balance in ${wallet.name}.`
      );
    }

    if (Math.abs(netWalletDelta) > 1e-9) {
      walletUpdates.push({ id: walletId, nextBalance: nextWalletBalance });
    }
  }

  // 4. Commit all rounded balance mutations
  for (const upd of pocketUpdates) {
    await db.runAsync('UPDATE pockets SET balance = ? WHERE id = ?', upd.nextBalance, upd.id);
  }
  for (const upd of walletUpdates) {
    await db.runAsync('UPDATE wallets SET balance = ? WHERE id = ?', upd.nextBalance, upd.id);
  }
}

/**
 * Atomically adjusts wallet and optional pocket balance while preserving two core invariants:
 * 1. Pocket balances can never drop below zero.
 * 2. When a wallet has funds allocated into pockets, spending from Main Balance (`pocketId === ''`)
 *    cannot dip into allocated pocket reserves (`wallet.balance - allocatedSum`).
 */
async function applyTransactionBalanceDelta(
  db: SQLite.SQLiteDatabase,
  walletId: string,
  pocketId: string,
  delta: number
): Promise<void> {
  await applyBalanceDeltasBatch(db, [{ walletId, pocketId, delta }]);
}

// Seeds the factory category list. Runs once per install so a deleted default
// category stays deleted; pass force to restore factory state after a wipe.
export async function seedDefaultCategories(
  db: SQLite.SQLiteDatabase,
  force = false
): Promise<void> {
  if (!force) {
    const seededRow = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE key = 'defaults_seeded_v1'"
    );
    if (seededRow && seededRow.value === '1') return;
  }

  for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
    const cat = DEFAULT_CATEGORIES[i];
    const existing = await db.getFirstAsync<{ id: string; type: string }>(
      'SELECT id, type FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND (LOWER(TRIM(type)) = LOWER(TRIM(?)) OR type IS NULL OR type = "")',
      cat.name,
      cat.type
    );
    if (existing) {
      if (!existing.type || existing.type.toLowerCase() !== cat.type.toLowerCase()) {
        await db.runAsync('UPDATE categories SET type = ? WHERE id = ?', cat.type, existing.id);
      }
      if (cat.name === 'Others') {
        await db.runAsync(
          'UPDATE categories SET icon = ?, color = ? WHERE id = ?',
          cat.icon,
          cat.color,
          existing.id
        );
      }
    } else {
      const slug = cat.name.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 16);
      const catId = `cat_${cat.type[0]}_${slug}_${Date.now().toString(36)}_${i}`;
      await db.runAsync(
        `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default)
         VALUES (?, ?, ?, ?, ?, 1)`,
        catId,
        cat.name,
        cat.type,
        cat.icon,
        cat.color
      );
    }
  }

  await db.runAsync(
    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('defaults_seeded_v1', '1')"
  );
  await db.runAsync(
    "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('categories_v2_migrated', '1')"
  );
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    try {
      const db = await SQLite.openDatabaseAsync('aes_finance.db');

      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA busy_timeout = 5000;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS wallets (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'bank',
          balance REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'IDR',
          color TEXT NOT NULL DEFAULT '#CC785C',
          account_number TEXT DEFAULT '',
          sort_order INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS pockets (
          id TEXT PRIMARY KEY,
          wallet_id TEXT NOT NULL,
          name TEXT NOT NULL,
          balance REAL NOT NULL DEFAULT 0,
          target_amount REAL NOT NULL DEFAULT 0,
          icon TEXT NOT NULL DEFAULT 'Briefcase',
          color TEXT NOT NULL DEFAULT '#CC785C',
          FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'expense',
          icon TEXT NOT NULL DEFAULT 'HelpCircle',
          color TEXT NOT NULL DEFAULT '#CC785C',
          is_default INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS transactions (
          id TEXT PRIMARY KEY,
          wallet_id TEXT NOT NULL,
          pocket_id TEXT DEFAULT '',
          merchant_name TEXT NOT NULL,
          category TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'expense',
          amount REAL NOT NULL DEFAULT 0,
          currency TEXT NOT NULL DEFAULT 'IDR',
          tax_amount REAL DEFAULT 0,
          discount_amount REAL DEFAULT 0,
          timestamp TEXT NOT NULL,
          payment_method TEXT NOT NULL DEFAULT 'QRIS',
          notes TEXT,
          image_uri TEXT,
          transfer_pair_id TEXT DEFAULT NULL,
          exchange_rate REAL DEFAULT 0,
          FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS transaction_items (
          id TEXT PRIMARY KEY,
          transaction_id TEXT NOT NULL,
          name TEXT NOT NULL,
          quantity REAL NOT NULL DEFAULT 1,
          unit_price REAL NOT NULL DEFAULT 0,
          total_price REAL NOT NULL DEFAULT 0,
          category TEXT,
          FOREIGN KEY (transaction_id) REFERENCES transactions (id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS investment_assets (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'other',
          platform TEXT DEFAULT '',
          currency TEXT NOT NULL DEFAULT 'IDR',
          quantity REAL DEFAULT 0,
          unit_label TEXT DEFAULT '',
          cost_basis REAL NOT NULL DEFAULT 0,
          current_value REAL NOT NULL DEFAULT 0,
          linked_wallet_id TEXT DEFAULT '',
          notes TEXT DEFAULT '',
          updated_at TEXT NOT NULL,
          interest_rate REAL DEFAULT 0,
          tax_rate REAL DEFAULT 0,
          start_date TEXT DEFAULT '',
          maturity_date TEXT DEFAULT '',
          tenor_days INTEGER DEFAULT 0,
          rollover_mode TEXT DEFAULT 'non_aro'
        );

        CREATE TABLE IF NOT EXISTS investment_snapshots (
          id TEXT PRIMARY KEY,
          asset_id TEXT NOT NULL,
          snapshot_date TEXT NOT NULL,
          recorded_at TEXT NOT NULL,
          value REAL NOT NULL DEFAULT 0,
          unit_price REAL NOT NULL DEFAULT 0,
          quantity REAL NOT NULL DEFAULT 0,
          source TEXT NOT NULL DEFAULT 'update',
          UNIQUE(asset_id, snapshot_date)
        );
        CREATE INDEX IF NOT EXISTS idx_investment_snapshots_asset_date
          ON investment_snapshots (asset_id, snapshot_date ASC);
      `);

      // Migrate legacy tables missing newer columns safely
      await ensureColumn(db, 'wallets', 'type', "TEXT NOT NULL DEFAULT 'bank'");
      await ensureColumn(db, 'wallets', 'balance', 'REAL NOT NULL DEFAULT 0');
      await ensureColumn(db, 'wallets', 'currency', "TEXT NOT NULL DEFAULT 'IDR'");
      await ensureColumn(db, 'wallets', 'color', "TEXT NOT NULL DEFAULT '#CC785C'");
      await ensureColumn(db, 'wallets', 'account_number', "TEXT DEFAULT ''");
      await ensureColumn(db, 'wallets', 'sort_order', 'INTEGER DEFAULT 0');
      await ensureColumn(db, 'wallets', 'is_deleted', 'INTEGER DEFAULT 0');
      await ensureColumn(db, 'wallets', 'card_skin', "TEXT DEFAULT ''");

      await ensureColumn(db, 'categories', 'type', "TEXT NOT NULL DEFAULT 'expense'");
      await ensureColumn(db, 'categories', 'icon', "TEXT NOT NULL DEFAULT 'HelpCircle'");
      await ensureColumn(db, 'categories', 'color', "TEXT NOT NULL DEFAULT '#CC785C'");
      await ensureColumn(db, 'categories', 'is_default', 'INTEGER DEFAULT 0');

      await ensureColumn(db, 'transactions', 'currency', "TEXT NOT NULL DEFAULT 'IDR'");
      await ensureColumn(db, 'transactions', 'pocket_id', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'tax_amount', 'REAL DEFAULT 0');
      await ensureColumn(db, 'transactions', 'discount_amount', 'REAL DEFAULT 0');
      await ensureColumn(db, 'transactions', 'payment_method', "TEXT NOT NULL DEFAULT 'QRIS'");
      await ensureColumn(db, 'transactions', 'notes', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'image_uri', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'transfer_pair_id', 'TEXT DEFAULT NULL');
      await ensureColumn(db, 'transactions', 'exchange_rate', 'REAL DEFAULT 0');
      await ensureColumn(db, 'transactions', 'is_lent', 'INTEGER DEFAULT 0');
      await ensureColumn(db, 'transactions', 'lent_to', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'lent_repaid_amount', 'REAL DEFAULT 0');
      await ensureColumn(db, 'transactions', 'lent_status', "TEXT DEFAULT 'unsettled'");
      await ensureColumn(db, 'transactions', 'lent_parent_tx_id', 'TEXT DEFAULT NULL');
      await ensureColumn(db, 'transactions', 'deleted_wallet_name', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'deleted_pocket_name', "TEXT DEFAULT ''");
      await ensureColumn(db, 'transactions', 'investment_asset_id', 'TEXT DEFAULT NULL');
      await ensureColumn(db, 'transactions', 'investment_action', 'TEXT DEFAULT NULL');
      await ensureColumn(db, 'investment_assets', 'linked_wallet_id', "TEXT DEFAULT ''");
      await ensureColumn(db, 'investment_assets', 'interest_rate', 'REAL DEFAULT 0');
      await ensureColumn(db, 'investment_assets', 'tax_rate', 'REAL DEFAULT 0');
      await ensureColumn(db, 'investment_assets', 'start_date', "TEXT DEFAULT ''");
      await ensureColumn(db, 'investment_assets', 'maturity_date', "TEXT DEFAULT ''");
      await ensureColumn(db, 'investment_assets', 'tenor_days', 'INTEGER DEFAULT 0');
      await ensureColumn(db, 'investment_assets', 'rollover_mode', "TEXT DEFAULT 'non_aro'");

      await ensureColumn(db, 'pockets', 'target_amount', 'REAL NOT NULL DEFAULT 0');
      await ensureColumn(db, 'pockets', 'icon', "TEXT NOT NULL DEFAULT 'Briefcase'");
      await ensureColumn(db, 'pockets', 'color', "TEXT NOT NULL DEFAULT '#CC785C'");

      // Performance indexes (created after migrations so legacy tables already have every column)
      await db.execAsync(`
        CREATE INDEX IF NOT EXISTS idx_tx_wallet ON transactions (wallet_id);
        CREATE INDEX IF NOT EXISTS idx_tx_timestamp ON transactions (timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_tx_currency ON transactions (currency);
        CREATE INDEX IF NOT EXISTS idx_tx_pocket ON transactions (pocket_id);
        CREATE INDEX IF NOT EXISTS idx_tx_pair ON transactions (transfer_pair_id);
        CREATE INDEX IF NOT EXISTS idx_tx_lent_parent ON transactions (lent_parent_tx_id);
        CREATE INDEX IF NOT EXISTS idx_items_tx ON transaction_items (transaction_id);
        CREATE INDEX IF NOT EXISTS idx_pockets_wallet ON pockets (wallet_id);
      `);

      // Seed factory categories exactly once so a deleted default stays deleted
      await seedDefaultCategories(db);

      await removeSystemTransferCategory(db);
      await migrateCategoriesV2(db);
      await migrateCategoryIcons(db);

      // Auto-repair any wallets with null, empty, or whitespace-only names
      await db.runAsync(`
        UPDATE wallets 
        SET name = CASE 
          WHEN LOWER(TRIM(COALESCE(type, ''))) = 'cash' THEN 'Cash Wallet'
          WHEN LOWER(TRIM(COALESCE(type, ''))) = 'bank' THEN 'Bank Account'
          WHEN LOWER(TRIM(COALESCE(type, ''))) IN ('e-wallet', 'ewallet') THEN 'E-Wallet'
          WHEN LOWER(TRIM(COALESCE(type, ''))) = 'credit card' THEN 'Credit Card'
          WHEN LOWER(TRIM(COALESCE(type, ''))) = 'investment' THEN 'Investment Account'
          WHEN LOWER(TRIM(COALESCE(type, ''))) IN ('e-money', 'emoney') THEN 'E-Money'
          ELSE 'Main Account'
        END
        WHERE name IS NULL OR TRIM(name) = ''
      `);
      await db.runAsync(`UPDATE wallets SET name = TRIM(name) WHERE name != TRIM(name)`);

      // Ensure at least one wallet exists for fresh installation
      const walletCount = await db.getFirstAsync<{ count: number }>(
        'SELECT COUNT(*) as count FROM wallets WHERE COALESCE(is_deleted, 0) = 0'
      );
      if (!walletCount || walletCount.count === 0) {
        await db.runAsync(
          `INSERT OR IGNORE INTO wallets (id, name, type, balance, currency, color, account_number)
           VALUES ('w_primary_default', 'Cash Wallet', 'Cash', 0, 'IDR', '#CC785C', '')`
        );
      }

      const legacyTransferMigration = await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM app_settings WHERE key = 'transfers_legacy_migrated_v1'"
      );
      if (!legacyTransferMigration) {
        // Normalize any legacy transfer titles from "Transfer to X" to "From to To" (e.g. "BCA to GoPay")
        const legacyTransfers = await db.getAllAsync<{ id: string; wallet_id: string; merchant_name: string }>(
          "SELECT id, wallet_id, merchant_name FROM transactions WHERE category = 'Transfer' AND (merchant_name LIKE 'Transfer to %' OR merchant_name LIKE 'Transfer from %')"
        );
        if (legacyTransfers.length > 0) {
          const wRows = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM wallets');
          const wMap = new Map(wRows.map((w) => [w.id, w.name]));
          for (const lt of legacyTransfers) {
            if (lt.merchant_name.toLowerCase().startsWith('transfer to ')) {
              const fromName = wMap.get(lt.wallet_id) || 'Account';
              const toName = lt.merchant_name.replace(/^Transfer to\s+/i, '').trim();
              await db.runAsync(
                'UPDATE transactions SET merchant_name = ? WHERE id = ?',
                `${fromName} to ${toName}`,
                lt.id
              );
            } else if (lt.merchant_name.toLowerCase().startsWith('transfer from ')) {
              const toName = wMap.get(lt.wallet_id) || 'Account';
              const fromName = lt.merchant_name.replace(/^Transfer from\s+/i, '').trim();
              await db.runAsync(
                'UPDATE transactions SET merchant_name = ? WHERE id = ?',
                `${fromName} to ${toName}`,
                lt.id
              );
            }
          }
        }

        // Pair historical transfer legs that predate transfer_pair_id so deleting one leg
        // can never fall back to guessing (and deleting) an unrelated transfer.
        const unpaired = await db.getAllAsync<{
          id: string;
          merchant_name: string;
          type: TransactionType;
          amount: number;
          timestamp: string;
        }>(
          "SELECT id, merchant_name, type, amount, timestamp FROM transactions WHERE category = 'Transfer' AND transfer_pair_id IS NULL ORDER BY timestamp ASC"
        );

        if (unpaired.length > 1) {
          const consumed = new Set<string>();
          for (const out of unpaired) {
            if (consumed.has(out.id) || out.type !== 'expense') continue;
            const outTime = new Date(out.timestamp).getTime();
            const match = unpaired.find(
              (cand) =>
                !consumed.has(cand.id) &&
                cand.id !== out.id &&
                cand.type === 'income' &&
                cand.merchant_name === out.merchant_name &&
                Math.abs(cand.amount - out.amount) < 0.01 &&
                Math.abs(new Date(cand.timestamp).getTime() - outTime) <= 120000
            );
            if (match) {
              consumed.add(out.id);
              consumed.add(match.id);
              await db.runAsync('UPDATE transactions SET transfer_pair_id = ? WHERE id = ?', match.id, out.id);
              await db.runAsync('UPDATE transactions SET transfer_pair_id = ? WHERE id = ?', out.id, match.id);
            }
          }
        }

        // Clean up legacy transfer notes that had "Converted to/from ..." or "Rate: ..." or default "Transfer to/from ..." stuffed into notes
        const legacyNoteTransfers = await db.getAllAsync<{
          id: string;
          notes: string;
          exchange_rate: number;
        }>(
          "SELECT id, notes, COALESCE(exchange_rate, 0) as exchange_rate FROM transactions WHERE category = 'Transfer' AND notes IS NOT NULL AND notes != ''"
        );
        for (const row of legacyNoteTransfers) {
          let extractedRate = row.exchange_rate || 0;
          const rateMatch = row.notes.match(/Rate:\s*1\s*USD\s*=\s*Rp\s*([\d.,]+)/i);
          if (!extractedRate && rateMatch && rateMatch[1]) {
            const digits = Number(rateMatch[1].replace(/\./g, '').replace(',', '.'));
            if (isFinite(digits) && digits > 0) extractedRate = digits;
          }
          const cleanedParts = row.notes
            .split(/\s*•\s*/)
            .map((part) => part.trim())
            .filter(
              (part) =>
                part.length > 0 &&
                !/^Converted\s+(to|from)\s+(USD|IDR)$/i.test(part) &&
                !/^Rate:\s*1\s*USD\s*=/i.test(part) &&
                !/^Transfer\s+(to|from)\s+/i.test(part)
            );
          const cleanedNote = cleanedParts.join(' • ');
          if (cleanedNote !== row.notes || extractedRate !== (row.exchange_rate || 0)) {
            await db.runAsync(
              'UPDATE transactions SET notes = ?, exchange_rate = ? WHERE id = ?',
              cleanedNote,
              extractedRate,
              row.id
            );
          }
        }

        await db.runAsync(
          "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('transfers_legacy_migrated_v1', '1')"
        );
      }

      dbInstance = db;
      return db;
    } catch (err) {
      dbInitPromise = null;
      throw err;
    }
  })();

  return dbInitPromise;
}

// Categories Management
export async function getCategories(type?: TransactionType): Promise<Category[]> {
  const db = await getDatabase();
  let query = 'SELECT * FROM categories';
  let params: any[] = [];
  if (type) {
    query += ' WHERE type = ?';
    params.push(type);
  }
  query += ' ORDER BY is_default DESC, name ASC';

  const rows = await db.getAllAsync<any>(query, params);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type as TransactionType,
    icon: r.icon,
    color: r.color,
    isDefault: Boolean(r.is_default),
  }));
}

export async function createCategory(cat: Omit<Category, 'id' | 'isDefault'>): Promise<string> {
  if (isReservedTransferCategory(cat.name)) {
    throw new Error(
      '"Transfer" is reserved for internal account transfers. Please use the Transfer quick action instead.'
    );
  }
  const db = await getDatabase();
  return runSerializedWrite(async () => {
    const existing = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(type)) = LOWER(TRIM(?))',
      cat.name,
      cat.type
    );
    if (existing) {
      throw new Error(`A ${cat.type} category named "${cat.name.trim()}" already exists.`);
    }
    const id = `cat_custom_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    await db.runAsync(
      `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_default)
       VALUES (?, ?, ?, ?, ?, 0)`,
      id,
      cat.name.trim(),
      cat.type,
      cat.icon || 'HelpCircle',
      cat.color || '#CC785C'
    );
    return id;
  });
}

/**
 * Updates a category's icon (supported for both Standard default and Custom categories)
 * and optionally renames user-created Custom categories atomically with transaction history.
 */
export async function updateCategory(params: {
  id: string;
  icon: string;
  name?: string;
}): Promise<boolean> {
  const cleanIcon = (params.icon || '').trim();
  if (!cleanIcon) {
    throw new Error('Please choose a category icon.');
  }
  const db = await getDatabase();
  return withSerializedTransaction(db, async () => {
    const existing = await db.getFirstAsync<{
      id: string;
      name: string;
      type: string;
      is_default: number;
    }>('SELECT id, name, type, is_default FROM categories WHERE id = ?', params.id);
    if (!existing) return false;

    const requestedName = typeof params.name === 'string' ? params.name.trim() : '';
    const canRename = !existing.is_default && requestedName.length > 0 && requestedName !== existing.name;

    if (canRename) {
      if (isReservedTransferCategory(requestedName)) {
        throw new Error(
          '"Transfer" is reserved for internal account transfers. Please use a different name.'
        );
      }
      const duplicate = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM categories WHERE id != ? AND LOWER(TRIM(name)) = LOWER(TRIM(?)) AND LOWER(TRIM(type)) = LOWER(TRIM(?))',
        params.id,
        requestedName,
        existing.type
      );
      if (duplicate) {
        throw new Error(`A ${existing.type} category named "${requestedName}" already exists.`);
      }
      await db.runAsync(
        'UPDATE categories SET name = ?, icon = ? WHERE id = ?',
        requestedName,
        cleanIcon,
        params.id
      );
      await db.runAsync(
        'UPDATE transactions SET category = ? WHERE LOWER(TRIM(category)) = LOWER(TRIM(?)) AND LOWER(TRIM(type)) = LOWER(TRIM(?))',
        requestedName,
        existing.name,
        existing.type
      );
      await db.runAsync(
        'UPDATE transaction_items SET category = ? WHERE LOWER(TRIM(category)) = LOWER(TRIM(?))',
        requestedName,
        existing.name
      );
    } else {
      await db.runAsync(
        'UPDATE categories SET icon = ? WHERE id = ?',
        cleanIcon,
        params.id
      );
    }
    return true;
  });
}

export async function deleteCategory(id: string): Promise<boolean> {
  const db = await getDatabase();
  return runSerializedWrite(async () => {
    const cat = await db.getFirstAsync<{ type: string }>(
      'SELECT type FROM categories WHERE id = ?',
      id
    );
    if (!cat) return false;

    const sameTypeCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM categories WHERE type = ?',
      cat.type
    );
    if (sameTypeCount && sameTypeCount.count <= 1) {
      throw new Error(`At least one ${cat.type} category must remain.`);
    }

    await db.runAsync('DELETE FROM categories WHERE id = ?', id);
    return true;
  });
}

// Wallets Management
export async function getWallets(): Promise<Wallet[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM wallets WHERE COALESCE(is_deleted, 0) = 0 ORDER BY sort_order ASC, balance DESC'
  );
  return rows.map((r) => {
    const rawName = typeof r.name === 'string' ? r.name.trim() : '';
    const safeName = rawName || (r.type ? `${r.type} Account` : 'Account');
    return {
      id: r.id,
      name: safeName,
      type: r.type,
      balance: r.balance,
      currency: (r.currency as CurrencyType) || 'IDR',
      color: r.color,
      accountNumber: r.account_number || '',
      sortOrder: r.sort_order ?? 0,
      cardSkin: typeof r.card_skin === 'string' ? r.card_skin : '',
    };
  });
}

export async function createWallet(wallet: Omit<Wallet, 'id'>): Promise<string> {
  const db = await getDatabase();
  const id = 'w_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const currency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
  const safeBal = roundForCurrency(
    Number.isFinite(wallet.balance) ? wallet.balance : 0,
    currency
  );

  return runSerializedWrite(async () => {
    const maxOrderRow = await db.getFirstAsync<{ max_order: number | null }>(
      'SELECT MAX(sort_order) as max_order FROM wallets'
    );
    const nextOrder = (maxOrderRow?.max_order ?? -1) + 1;

    await db.runAsync(
      `INSERT INTO wallets (id, name, type, balance, currency, color, account_number, sort_order, card_skin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      wallet.name.trim(),
      wallet.type || 'bank',
      safeBal,
      currency,
      wallet.color || '#CC785C',
      wallet.accountNumber || '',
      wallet.sortOrder ?? nextOrder,
      (wallet.cardSkin || '').trim()
    );
    return id;
  });
}

export async function updateWalletsOrder(orderedWalletIds: string[]): Promise<void> {
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    for (let index = 0; index < orderedWalletIds.length; index++) {
      await db.runAsync(
        'UPDATE wallets SET sort_order = ? WHERE id = ?',
        index,
        orderedWalletIds[index]
      );
    }
  });
}

export async function updateWalletName(
  id: string,
  newName: string,
  newType?: string,
  newAccountNumber?: string,
  newCardSkin?: string
): Promise<void> {
  const db = await getDatabase();
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('Account name cannot be empty.');
  await runSerializedWrite(async () => {
    const setClauses = ['name = ?'];
    const params: any[] = [trimmed];
    if (newType !== undefined) {
      setClauses.push('type = ?');
      params.push(newType.trim() || 'Bank');
    }
    if (newAccountNumber !== undefined) {
      setClauses.push('account_number = ?');
      params.push(newAccountNumber.trim());
    }
    if (newCardSkin !== undefined) {
      setClauses.push('card_skin = ?');
      params.push(newCardSkin.trim());
    }
    params.push(id);
    await db.runAsync(`UPDATE wallets SET ${setClauses.join(', ')} WHERE id = ?`, ...params);
  });
}

export interface ReconcileWalletBalanceOptions {
  logTransaction?: boolean;
  merchantName?: string;
  category?: string;
  notes?: string;
  paymentMethod?: string;
}

export interface ReconcileWalletBalanceResult {
  oldTotal: number;
  newTotal: number;
  oldMain: number;
  newMain: number;
  allocated: number;
  delta: number;
  loggedTxId?: string;
}

function inferAdjustmentPaymentMethod(walletType?: string): string {
  const t = (walletType || '').trim().toLowerCase();
  if (t === 'cash') return 'Cash';
  if (t === 'e-wallet' || t === 'ewallet') return 'E-Wallet';
  if (t === 'e-money' || t === 'emoney') return 'E-Money';
  if (t === 'credit card') return 'Credit Card';
  return 'Bank Transfer';
}

/**
 * Atomically reconciles either the wallet's unallocated main balance (`mode: 'main'`,
 * keeping allocated pocket balances untouched) or the full wallet balance (`mode: 'total'`).
 * Optionally logs the computed delta as an income/expense transaction in the same SQLite
 * transaction so History and Analytics stay in sync.
 */
export async function reconcileWalletBalance(
  id: string,
  targetBalance: number,
  mode: 'main' | 'total' = 'total',
  options?: ReconcileWalletBalanceOptions
): Promise<ReconcileWalletBalanceResult> {
  const db = await getDatabase();
  if (!Number.isFinite(targetBalance) || targetBalance < 0) {
    throw new Error('Balance must be a valid non-negative number.');
  }
  let result: ReconcileWalletBalanceResult = {
    oldTotal: 0,
    newTotal: 0,
    oldMain: 0,
    newMain: 0,
    allocated: 0,
    delta: 0,
  };

  await withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{
      balance: number;
      currency: CurrencyType;
      type: string;
    }>(
      'SELECT balance, currency, type FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      id
    );
    if (!wallet) throw new Error('Account not found.');

    const allocatedRow = await db.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(balance), 0) AS total FROM pockets WHERE wallet_id = ?',
      id
    );
    const allocated = roundForCurrency(Number(allocatedRow?.total) || 0, wallet.currency);
    const oldTotal = roundForCurrency(Number(wallet.balance) || 0, wallet.currency);
    const oldMain = roundForCurrency(oldTotal - allocated, wallet.currency);

    let newTotal: number;
    let newMain: number;
    if (mode === 'main') {
      newMain = roundForCurrency(targetBalance, wallet.currency);
      newTotal = roundForCurrency(allocated + newMain, wallet.currency);
    } else {
      newTotal = roundForCurrency(targetBalance, wallet.currency);
      if (allocated > 0.005 && newTotal < allocated - 0.005) {
        throw new InsufficientFundsError(
          'allocate',
          allocated,
          'Balance cannot be lower than allocated pocket funds. Release pocket funds first.'
        );
      }
      newMain = roundForCurrency(newTotal - allocated, wallet.currency);
    }

    const delta = roundForCurrency(newTotal - oldTotal, wallet.currency);
    await db.runAsync('UPDATE wallets SET balance = ? WHERE id = ?', newTotal, id);

    let loggedTxId: string | undefined;
    const eps = wallet.currency === 'USD' ? 0.0001 : 0;
    if (options?.logTransaction && Math.abs(delta) > eps) {
      const txType: TransactionType = delta > 0 ? 'income' : 'expense';
      const absAmount = roundForCurrency(Math.abs(delta), wallet.currency);
      const txId = `tx_adj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const merchantName =
        (options.merchantName || 'Balance Adjustment').trim().slice(0, 120) || 'Balance Adjustment';
      const rawCat = (options.category || 'Others').trim().slice(0, 60);
      const category = rawCat && !isReservedTransferCategory(rawCat) ? rawCat : 'Others';
      const rawMethod = (options.paymentMethod || '').trim().slice(0, 60);
      const paymentMethod =
        rawMethod && rawMethod.toLowerCase() !== 'transfer'
          ? rawMethod
          : inferAdjustmentPaymentMethod(wallet.type);
      // Avoid embedding raw balance numbers inside notes so privacy mode never leaks amounts
      const notes =
        (
          options.notes ||
          (mode === 'main' ? 'Reconciled main balance' : 'Reconciled total balance')
        )
          .trim()
          .slice(0, 500);

      await db.runAsync(
        `INSERT INTO transactions
         (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, is_lent, lent_to, lent_repaid_amount, lent_status)
         VALUES (?, ?, '', ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, '', 0, '', 0, 'settled')`,
        txId,
        id,
        merchantName,
        category,
        txType,
        absAmount,
        wallet.currency,
        new Date().toISOString(),
        paymentMethod,
        notes
      );
      loggedTxId = txId;
    }

    result = { oldTotal, newTotal, oldMain, newMain, allocated, delta, loggedTxId };
  });

  return result;
}

export async function adjustWalletBalance(id: string, newBalance: number): Promise<void> {
  await reconcileWalletBalance(id, newBalance, 'total');
}

export async function deleteWallet(id: string): Promise<void> {
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const remaining = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM wallets WHERE COALESCE(is_deleted, 0) = 0'
    );
    if (!remaining || remaining.count <= 1) {
      throw new Error(
        'At least one account must remain. Create another account before deleting this one.'
      );
    }

    const wallet = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
    }>(
      'SELECT id, name, balance FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      id
    );
    if (!wallet) return;

    if (Math.abs(wallet.balance) > 0.005) {
      throw new Error(
        'Cannot delete an account with remaining balance. Please transfer or clear all funds until the balance is 0.'
      );
    }

    const pocketsWithBalance = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM pockets WHERE wallet_id = ? AND ABS(balance) > 0.005',
      id
    );
    if (pocketsWithBalance && pocketsWithBalance.count > 0) {
      throw new Error(
        'Cannot delete an account while its pockets still hold funds. Please release all pocket funds first.'
      );
    }

    const activeLoans = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM transactions WHERE wallet_id = ? AND is_lent = 1 AND COALESCE(lent_status, 'unsettled') != 'settled'",
      id
    );
    if (activeLoans && activeLoans.count > 0) {
      throw new Error(
        'Cannot delete an account with unsettled loans or debts. Please settle them completely first.'
      );
    }

    // 1. Stamp any remaining pocket names onto transactions before deleting pockets
    const walletPockets = await db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM pockets WHERE wallet_id = ?',
      id
    );
    for (const p of walletPockets) {
      await db.runAsync(
        "UPDATE transactions SET deleted_pocket_name = ?, pocket_id = '' WHERE pocket_id = ? AND (deleted_pocket_name IS NULL OR deleted_pocket_name = '')",
        p.name,
        p.id
      );
    }

    // 2. Stamp the deleted account name onto all historical transactions in this account
    await db.runAsync(
      'UPDATE transactions SET deleted_wallet_name = ? WHERE wallet_id = ?',
      wallet.name,
      id
    );

    // 3. Delete empty pockets in this account and soft-delete the wallet so transactions stay archived
    await db.runAsync("UPDATE investment_assets SET linked_wallet_id = '' WHERE linked_wallet_id = ?", id);
    await db.runAsync('DELETE FROM pockets WHERE wallet_id = ?', id);
    await db.runAsync('UPDATE wallets SET is_deleted = 1, balance = 0 WHERE id = ?', id);
  });
}

// Pockets (Sub-Accounts) Management
export async function getPockets(): Promise<Pocket[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>('SELECT * FROM pockets ORDER BY balance DESC, name ASC');
  return rows.map((r) => ({
    id: r.id,
    walletId: r.wallet_id,
    name: r.name,
    balance: r.balance,
    targetAmount: r.target_amount || 0,
    icon: r.icon || 'Briefcase',
    color: r.color || '#CC785C',
  }));
}

export async function createPocket(pocket: Omit<Pocket, 'id'>): Promise<string> {
  const db = await getDatabase();
  const id = 'p_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  await withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{ balance: number; currency: CurrencyType }>(
      'SELECT balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      pocket.walletId
    );
    if (!wallet) {
      throw new Error('Main account does not exist. Please select a valid account.');
    }
    const walletCurrency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
    if (!Number.isFinite(pocket.balance) || pocket.balance < 0) {
      throw new Error('Pocket starting balance must be a valid non-negative number.');
    }
    if (
      pocket.targetAmount !== undefined &&
      (!Number.isFinite(pocket.targetAmount) || pocket.targetAmount < 0)
    ) {
      throw new Error('Pocket target goal must be a valid non-negative number.');
    }
    const safeBal = roundForCurrency(pocket.balance, walletCurrency);
    const safeTarget = roundForCurrency(pocket.targetAmount || 0, walletCurrency);
    const allocatedRow = await db.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(balance), 0) as total FROM pockets WHERE wallet_id = ?',
      pocket.walletId
    );
    const currentWalletBal = wallet.balance;
    const currentAllocated = allocatedRow ? allocatedRow.total : 0;
    const unallocated = roundForCurrency(
      Math.max(currentWalletBal - currentAllocated, 0),
      walletCurrency
    );

    if (safeBal > unallocated + 1e-9) {
      throw new InsufficientFundsError(
        'allocate',
        unallocated,
        'The starting balance exceeds the unallocated funds in this account.'
      );
    }

    await db.runAsync(
      `INSERT INTO pockets (id, wallet_id, name, balance, target_amount, icon, color)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      pocket.walletId,
      pocket.name.trim(),
      safeBal,
      safeTarget,
      pocket.icon || 'Briefcase',
      pocket.color || '#CC785C'
    );
  });
  return id;
}

export async function adjustPocketBalance(pocketId: string, delta: number): Promise<void> {
  if (!Number.isFinite(delta)) {
    throw new Error('Adjustment amount must be a valid number.');
  }
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const pocket = await db.getFirstAsync<{ wallet_id: string; balance: number }>(
      'SELECT wallet_id, balance FROM pockets WHERE id = ?',
      pocketId
    );
    if (!pocket) throw new Error('Pocket not found.');

    const wallet = await db.getFirstAsync<{ balance: number; currency: CurrencyType }>(
      'SELECT balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      pocket.wallet_id
    );
    if (!wallet) throw new Error('Parent account not found.');
    const walletCurrency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';

    if (delta > 0) {
      const allocatedRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) as total FROM pockets WHERE wallet_id = ?',
        pocket.wallet_id
      );
      const unallocated = roundForCurrency(
        Math.max(wallet.balance - (allocatedRow ? allocatedRow.total : 0), 0),
        walletCurrency
      );
      const nextBalance = roundForCurrency(pocket.balance + delta, walletCurrency);
      const effectiveDelta = roundForCurrency(nextBalance - pocket.balance, walletCurrency);
      if (effectiveDelta > unallocated + 1e-9) {
        throw new InsufficientFundsError(
          'allocate',
          unallocated,
          'The amount exceeds the unallocated funds in this account.'
        );
      }
      await db.runAsync('UPDATE pockets SET balance = ? WHERE id = ?', nextBalance, pocketId);
    } else if (delta < 0) {
      const releaseAmount = roundForCurrency(Math.abs(delta), walletCurrency);
      const currentPocketBal = roundForCurrency(pocket.balance, walletCurrency);
      if (releaseAmount > currentPocketBal + 1e-9) {
        throw new InsufficientFundsError(
          'release',
          currentPocketBal,
          'You cannot release more than the current pocket balance.'
        );
      }
      const nextBalance = Math.max(0, roundForCurrency(pocket.balance - releaseAmount, walletCurrency));
      await db.runAsync('UPDATE pockets SET balance = ? WHERE id = ?', nextBalance, pocketId);
    }
  });
}

/**
 * Direct real-value balance adjustment for a pocket (e.g. investment fluctuations,
 * interest yield, portfolio market value changes).
 *
 * Automatically keeps the unallocated free balance intact by adjusting the
 * parent wallet's total balance by the exact same delta.
 */
export async function setPocketBalanceDirect(
  pocketId: string,
  newBalance: number
): Promise<{ oldBalance: number; newBalance: number; delta: number }> {
  const db = await getDatabase();
  let result = { oldBalance: 0, newBalance: 0, delta: 0 };

  await withSerializedTransaction(db, async () => {
    const pocket = await db.getFirstAsync<{ wallet_id: string; balance: number }>(
      'SELECT wallet_id, balance FROM pockets WHERE id = ?',
      pocketId
    );
    if (!pocket) throw new Error('Pocket not found.');

    const wallet = await db.getFirstAsync<{ balance: number; currency: CurrencyType }>(
      'SELECT balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      pocket.wallet_id
    );
    if (!wallet) throw new Error('Parent account not found.');

    const safeNewBalance = roundForCurrency(
      isNaN(newBalance) || newBalance < 0 ? 0 : newBalance,
      wallet.currency
    );
    const oldBalance = Number(pocket.balance) || 0;
    const delta = safeNewBalance - oldBalance;

    if (delta !== 0) {
      const otherPocketsRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) AS total FROM pockets WHERE wallet_id = ? AND id != ?',
        pocket.wallet_id,
        pocketId
      );
      const otherPocketsSum = Number(otherPocketsRow?.total) || 0;
      const nextAllocatedSum = roundForCurrency(otherPocketsSum + safeNewBalance, wallet.currency);
      const nextWalletBalance = roundForCurrency(wallet.balance + delta, wallet.currency);
      if (nextWalletBalance < nextAllocatedSum - 0.005) {
        throw new Error(
          delta > 0
            ? 'Cannot increase this pocket while the parent account has a negative Main Balance. Settle the negative Main Balance first.'
            : 'Cannot reduce this pocket because the parent account balance would drop below allocated pockets.'
        );
      }

      await db.runAsync(
        'UPDATE pockets SET balance = ? WHERE id = ?',
        safeNewBalance,
        pocketId
      );
      await db.runAsync(
        'UPDATE wallets SET balance = ? WHERE id = ?',
        nextWalletBalance,
        pocket.wallet_id
      );
    }

    result = { oldBalance, newBalance: safeNewBalance, delta };
  });

  return result;
}

export async function applyAllocationPlanToWallet(
  walletId: string,
  distributions: { pocketId: string; amount: number }[]
): Promise<void> {
  const validDistributions = distributions.filter(
    (d) => Number.isFinite(d.amount) && d.amount > 0 && d.pocketId
  );
  if (validDistributions.length === 0) return;

  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{ balance: number; currency: CurrencyType }>(
      'SELECT balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      walletId
    );
    if (!wallet) throw new Error('Account not found.');
    const walletCurrency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';

    // Pre-round and aggregate per pocketId so duplicate mappings or fractional cents never exceed wallet.balance
    const aggregatedByPocket = new Map<string, number>();
    for (const item of validDistributions) {
      const roundedItem = roundForCurrency(item.amount, walletCurrency);
      if (roundedItem <= 0) continue;
      aggregatedByPocket.set(
        item.pocketId,
        roundForCurrency((aggregatedByPocket.get(item.pocketId) || 0) + roundedItem, walletCurrency)
      );
    }
    if (aggregatedByPocket.size === 0) return;

    const existingPockets = await db.getAllAsync<{ id: string; balance: number }>(
      'SELECT id, balance FROM pockets WHERE wallet_id = ?',
      walletId
    );
    const pocketBalanceMap = new Map(existingPockets.map((p) => [p.id, p.balance]));
    const currentAllocated = existingPockets.reduce((sum, p) => sum + p.balance, 0);
    const unallocated = roundForCurrency(
      Math.max(wallet.balance - currentAllocated, 0),
      walletCurrency
    );

    let totalRoundedToAllocate = 0;
    for (const [pocketId, addAmount] of aggregatedByPocket.entries()) {
      if (!pocketBalanceMap.has(pocketId)) continue;
      totalRoundedToAllocate = roundForCurrency(totalRoundedToAllocate + addAmount, walletCurrency);
    }

    if (totalRoundedToAllocate > unallocated + 1e-9) {
      throw new InsufficientFundsError(
        'allocate',
        unallocated,
        'The total allocation amount exceeds available unallocated funds.'
      );
    }

    for (const [pocketId, addAmount] of aggregatedByPocket.entries()) {
      const currBal = pocketBalanceMap.get(pocketId);
      if (currBal === undefined) continue;
      const nextPocketBalance = roundForCurrency(currBal + addAmount, walletCurrency);
      await db.runAsync(
        'UPDATE pockets SET balance = ? WHERE id = ? AND wallet_id = ?',
        nextPocketBalance,
        pocketId,
        walletId
      );
    }
  });
}

export async function updatePocketName(
  id: string,
  newName: string,
  newIcon?: string,
  newTargetAmount?: number
): Promise<void> {
  const db = await getDatabase();
  const trimmed = newName.trim();
  if (!trimmed) throw new Error('Pocket name cannot be empty.');

  const hasIcon = newIcon !== undefined && newIcon.trim().length > 0;
  const hasTarget = newTargetAmount !== undefined;

  await runSerializedWrite(async () => {
    if (hasTarget) {
      const pocketRow = await db.getFirstAsync<{ currency: CurrencyType }>(
        `SELECT w.currency
         FROM pockets p
         LEFT JOIN wallets w ON w.id = p.wallet_id
         WHERE p.id = ?`,
        id
      );
      const currency: CurrencyType = pocketRow?.currency === 'USD' ? 'USD' : 'IDR';
      const safeTarget = roundForCurrency(
        isNaN(newTargetAmount) || newTargetAmount < 0 ? 0 : newTargetAmount,
        currency
      );

      if (hasIcon) {
        await db.runAsync(
          'UPDATE pockets SET name = ?, icon = ?, target_amount = ? WHERE id = ?',
          trimmed,
          newIcon!.trim(),
          safeTarget,
          id
        );
      } else {
        await db.runAsync(
          'UPDATE pockets SET name = ?, target_amount = ? WHERE id = ?',
          trimmed,
          safeTarget,
          id
        );
      }
      return;
    }

    if (hasIcon) {
      await db.runAsync(
        'UPDATE pockets SET name = ?, icon = ? WHERE id = ?',
        trimmed,
        newIcon!.trim(),
        id
      );
    } else {
      await db.runAsync('UPDATE pockets SET name = ? WHERE id = ?', trimmed, id);
    }
  });
}

export async function deletePocket(id: string): Promise<void> {
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const pocket = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
    }>('SELECT id, name, balance FROM pockets WHERE id = ?', id);
    if (!pocket) return;

    if (Math.abs(pocket.balance) > 0.005) {
      throw new Error(
        'Cannot delete a pocket with remaining balance. Please release or move all funds to the main account first.'
      );
    }

    const activeLoans = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) as count FROM transactions WHERE pocket_id = ? AND is_lent = 1 AND COALESCE(lent_status, 'unsettled') != 'settled'",
      id
    );
    if (activeLoans && activeLoans.count > 0) {
      throw new Error(
        'Cannot delete a pocket with unsettled loans or debts. Please settle them completely first.'
      );
    }

    await db.runAsync(
      "UPDATE transactions SET deleted_pocket_name = ?, pocket_id = '' WHERE pocket_id = ?",
      pocket.name,
      id
    );
    await db.runAsync('DELETE FROM pockets WHERE id = ?', id);
  });
}

// Transactions Management (line items are fetched on demand via getTransactionItems to keep memory low)
export async function getTransactions(): Promise<Transaction[]> {
  const db = await getDatabase();
  const txRows = await db.getAllAsync<any>(
    'SELECT * FROM transactions ORDER BY timestamp DESC'
  );

  if (txRows.length === 0) return [];

  const walletRows = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM wallets');
  const walletMap = new Map(walletRows.map((w) => [w.id, w.name]));
  const rowById = new Map(txRows.map((r) => [r.id, r]));

  return txRows.map((r) => {
    let merchantName = r.merchant_name;
    if (r.category === 'Transfer') {
      if (merchantName.toLowerCase().startsWith('transfer to ')) {
        const toAcc = merchantName.replace(/^Transfer to\s+/i, '').trim();
        const fromAcc = walletMap.get(r.wallet_id) || 'Account';
        merchantName = `${fromAcc} to ${toAcc}`;
      } else if (merchantName.toLowerCase().startsWith('transfer from ')) {
        const fromAcc = merchantName.replace(/^Transfer from\s+/i, '').trim();
        const toAcc = walletMap.get(r.wallet_id) || 'Account';
        merchantName = `${fromAcc} to ${toAcc}`;
      }
    }

    const pairedRow = r.transfer_pair_id ? rowById.get(r.transfer_pair_id) : undefined;

    return {
      id: r.id,
      walletId: r.wallet_id,
      pocketId: r.pocket_id || '',
      merchantName,
      category: r.category,
      type: r.type as TransactionType,
      amount: r.amount,
      currency: (r.currency as CurrencyType) || 'IDR',
      taxAmount: r.tax_amount,
      discountAmount: r.discount_amount,
      timestamp: r.timestamp,
      paymentMethod: r.payment_method,
      notes: r.notes,
      imageUri: r.image_uri,
      transferPairId: r.transfer_pair_id || undefined,
      exchangeRate: r.exchange_rate ? Number(r.exchange_rate) : undefined,
      isLent: Boolean(r.is_lent),
      lentTo: r.lent_to || '',
      lentRepaidAmount: Number(r.lent_repaid_amount) || 0,
      lentStatus: (r.lent_status || (r.is_lent ? 'unsettled' : 'settled')) as LentStatus,
      lentParentTxId: r.lent_parent_tx_id || undefined,
      investmentAssetId: r.investment_asset_id || undefined,
      investmentAction:
        r.investment_action === 'buy' || r.investment_action === 'sell'
          ? r.investment_action
          : undefined,
      deletedWalletName: r.deleted_wallet_name || undefined,
      deletedPocketName: r.deleted_pocket_name || undefined,
      pairedDeletedWalletName: pairedRow?.deleted_wallet_name || undefined,
      pairedPocketId: pairedRow?.pocket_id || undefined,
      pairedDeletedPocketName: pairedRow?.deleted_pocket_name || undefined,
    };
  });
}

export async function getTransactionItems(transactionId: string): Promise<TransactionItem[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM transaction_items WHERE transaction_id = ?',
    transactionId
  );
  return rows.map((it) => ({
    id: it.id,
    transactionId: it.transaction_id,
    name: it.name,
    quantity: it.quantity,
    unitPrice: it.unit_price,
    totalPrice: it.total_price,
    category: it.category,
  }));
}

export async function insertTransactionWithItems(
  tx: Omit<Transaction, 'id'>,
  items: Omit<TransactionItem, 'id' | 'transactionId'>[] = []
): Promise<string> {
  if (!Number.isFinite(tx.amount) || tx.amount <= 0) {
    throw new Error('Transaction amount must be greater than zero.');
  }
  if (isReservedTransferCategory(tx.category)) {
    throw new Error(
      '"Transfer" is reserved for internal account transfers. Please use Transfer instead.'
    );
  }
  const db = await getDatabase();
  const txId = 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  await withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{ id: string; currency: CurrencyType }>(
      'SELECT id, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      tx.walletId
    );
    if (!wallet) {
      throw new Error('Target account not found. Please select an active account.');
    }
    const walletCurrency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
    if (tx.currency && tx.currency !== walletCurrency) {
      throw new Error(
        `Transaction currency (${tx.currency}) must match the selected account currency (${walletCurrency}).`
      );
    }
    const safeAmount = roundForCurrency(tx.amount, walletCurrency);
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      throw new Error('Transaction amount must be greater than zero.');
    }
    const safeTax = roundForCurrency(
      Number.isFinite(tx.taxAmount) && (tx.taxAmount ?? 0) >= 0 ? (tx.taxAmount ?? 0) : 0,
      walletCurrency
    );
    const safeDiscount = roundForCurrency(
      Number.isFinite(tx.discountAmount) && (tx.discountAmount ?? 0) >= 0 ? (tx.discountAmount ?? 0) : 0,
      walletCurrency
    );
    const safeRepaid = roundForCurrency(
      Number.isFinite(tx.lentRepaidAmount) && (tx.lentRepaidAmount ?? 0) >= 0 ? (tx.lentRepaidAmount ?? 0) : 0,
      walletCurrency
    );

    await db.runAsync(
      `INSERT INTO transactions 
       (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, is_lent, lent_to, lent_repaid_amount, lent_status, lent_parent_tx_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      txId,
      tx.walletId,
      tx.pocketId || '',
      tx.merchantName,
      tx.category,
      tx.type,
      safeAmount,
      walletCurrency,
      safeTax,
      safeDiscount,
      tx.timestamp,
      tx.paymentMethod,
      tx.notes || '',
      tx.imageUri || '',
      tx.isLent ? 1 : 0,
      tx.lentTo || '',
      safeRepaid,
      tx.lentStatus || (tx.isLent ? 'unsettled' : 'settled'),
      tx.lentParentTxId || null
    );

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const itemId = 'item_' + Date.now() + '_' + i + '_' + Math.random().toString(36).substring(2, 7);
      await db.runAsync(
        `INSERT INTO transaction_items (id, transaction_id, name, quantity, unit_price, total_price, category)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        itemId,
        txId,
        item.name,
        item.quantity,
        item.unitPrice,
        item.totalPrice,
        item.category || tx.category
      );
    }

    // Adjust wallet and optional pocket balance while protecting pocket reserves
    const balanceDelta = tx.type === 'expense' ? -safeAmount : safeAmount;
    await applyTransactionBalanceDelta(db, tx.walletId, tx.pocketId || '', balanceDelta);
  });

  return txId;
}

/**
 * Batch insert multiple transactions extracted from a bank/e-wallet e-Statement
 * inside a single atomic SQLite transaction. Optionally updates the target wallet/pocket balance(s).
 */
export async function insertStatementTransactionsBatch(
  txs: Omit<Transaction, 'id'>[],
  options: { updateWalletBalance: boolean } = { updateWalletBalance: true }
): Promise<string[]> {
  if (!txs || txs.length === 0) return [];
  const db = await getDatabase();
  const createdIds: string[] = [];
  const baseNow = Date.now();

  await withSerializedTransaction(db, async () => {
    const balanceLegs: BalanceDeltaLeg[] = [];

    for (let i = 0; i < txs.length; i++) {
      const tx = txs[i];
      if (!Number.isFinite(tx.amount) || tx.amount <= 0) {
        throw new Error('Every statement transaction must have an amount greater than zero.');
      }
      const wallet = await db.getFirstAsync<{ id: string; currency: CurrencyType }>(
        'SELECT id, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
        tx.walletId
      );
      if (!wallet) {
        throw new Error('Target account not found. Please select a valid account.');
      }
      const walletCurrency: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
      if (tx.currency && tx.currency !== walletCurrency) {
        throw new Error(
          `Statement transaction currency (${tx.currency}) must match the target account currency (${walletCurrency}).`
        );
      }
      const safeAmount = roundForCurrency(tx.amount, walletCurrency);
      if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
        throw new Error('Every statement transaction must have an amount greater than zero.');
      }
      const safeTax = roundForCurrency(
        Number.isFinite(tx.taxAmount) && (tx.taxAmount ?? 0) >= 0 ? (tx.taxAmount ?? 0) : 0,
        walletCurrency
      );
      const safeDiscount = roundForCurrency(
        Number.isFinite(tx.discountAmount) && (tx.discountAmount ?? 0) >= 0 ? (tx.discountAmount ?? 0) : 0,
        walletCurrency
      );

      const txId =
        'tx_' + (baseNow + i) + '_' + Math.random().toString(36).substring(2, 7);
      createdIds.push(txId);

      await db.runAsync(
        `INSERT INTO transactions 
         (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        txId,
        tx.walletId,
        tx.pocketId || '',
        tx.merchantName,
        tx.category,
        tx.type,
        safeAmount,
        walletCurrency,
        safeTax,
        safeDiscount,
        tx.timestamp,
        tx.paymentMethod || 'Bank Transfer',
        tx.notes || '',
        tx.imageUri || ''
      );

      if (options.updateWalletBalance) {
        const delta = tx.type === 'expense' ? -safeAmount : safeAmount;
        balanceLegs.push({
          walletId: tx.walletId,
          pocketId: tx.pocketId || '',
          delta,
        });
      }
    }

    if (options.updateWalletBalance && balanceLegs.length > 0) {
      await applyBalanceDeltasBatch(db, balanceLegs);
    }
  });

  return createdIds;
}

export async function deleteTransaction(id: string): Promise<void> {
  const db = await getDatabase();
  const imagesToDelete: string[] = [];
  await withSerializedTransaction(db, async () => {
    const tx = await db.getFirstAsync<{
      id: string;
      wallet_id: string;
      pocket_id: string;
      type: TransactionType;
      amount: number;
      category: string;
      payment_method: string;
      merchant_name: string;
      image_uri?: string;
      transfer_pair_id?: string;
      is_lent?: number;
      lent_parent_tx_id?: string;
      deleted_wallet_name?: string;
      deleted_pocket_name?: string;
    }>(
      'SELECT id, wallet_id, pocket_id, type, amount, category, payment_method, merchant_name, image_uri, transfer_pair_id, is_lent, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
      id
    );

    if (!tx) return;
    if (tx.deleted_wallet_name || tx.deleted_pocket_name) {
      throw new Error('This archived transaction belongs to a deleted account or pocket and cannot be deleted.');
    }

    // Collect every leg that will be deleted so net balances are validated atomically
    // (prevents false InsufficientFundsError when reverting a Lent loan + its repayments)
    const rowsToDelete: {
      id: string;
      wallet_id: string;
      pocket_id: string;
      type: TransactionType;
      amount: number;
      image_uri?: string;
    }[] = [];
    const seenIds = new Set<string>();
    const addRowToDelete = (row: typeof rowsToDelete[number]) => {
      if (seenIds.has(row.id)) return;
      seenIds.add(row.id);
      rowsToDelete.push(row);
    };

    // If this repayment belongs to an archived loan on a deleted account, keep both immutable
    if (tx.lent_parent_tx_id) {
      const parentLoan = await db.getFirstAsync<{
        deleted_wallet_name?: string;
        deleted_pocket_name?: string;
      }>(
        'SELECT deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
        tx.lent_parent_tx_id
      );
      if (parentLoan && (parentLoan.deleted_wallet_name || parentLoan.deleted_pocket_name)) {
        throw new Error('This repayment settles an archived loan on a deleted account and cannot be deleted.');
      }
    }

    // If target transaction is a lent transaction, collect any child repayments linked to it
    if (tx.is_lent) {
      const childRepayments = await db.getAllAsync<{
        id: string;
        wallet_id: string;
        pocket_id: string;
        type: TransactionType;
        amount: number;
        image_uri?: string;
        deleted_wallet_name?: string;
        deleted_pocket_name?: string;
      }>(
        'SELECT id, wallet_id, pocket_id, type, amount, image_uri, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE lent_parent_tx_id = ?',
        tx.id
      );
      const hasArchivedChild = childRepayments.some(
        (c) => Boolean(c.deleted_wallet_name || c.deleted_pocket_name)
      );
      if (hasArchivedChild) {
        throw new Error('This loan has repayments recorded on a deleted account and cannot be deleted.');
      }
      for (const child of childRepayments) {
        addRowToDelete(child);
      }
    }

    // Only an explicit pair id is trusted. Historical legs are paired during DB init,
    // so we never guess (and delete) an unrelated transfer.
    if (tx.transfer_pair_id) {
      const pairedTx = await db.getFirstAsync<typeof tx>(
        'SELECT id, wallet_id, pocket_id, type, amount, category, payment_method, merchant_name, image_uri, transfer_pair_id, is_lent, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
        tx.transfer_pair_id
      );
      if (pairedTx && (pairedTx.deleted_wallet_name || pairedTx.deleted_pocket_name)) {
        throw new Error('This transfer involves a deleted account and cannot be deleted.');
      }
      if (pairedTx) {
        addRowToDelete(pairedTx);
      }
    }

    addRowToDelete(tx);

    // Apply all balance reversals together against net post-delete balances
    await applyBalanceDeltasBatch(
      db,
      rowsToDelete.map((targetTx) => ({
        walletId: targetTx.wallet_id,
        pocketId: targetTx.pocket_id || '',
        delta: targetTx.type === 'expense' ? targetTx.amount : -targetTx.amount,
      }))
    );

    for (const targetTx of rowsToDelete) {
      await db.runAsync('DELETE FROM transaction_items WHERE transaction_id = ?', targetTx.id);
      await db.runAsync('DELETE FROM transactions WHERE id = ?', targetTx.id);
      if (targetTx.image_uri) {
        imagesToDelete.push(targetTx.image_uri);
      }
    }

    // If this deleted transaction was a repayment for a lent loan, recalculate parent loan repaid amount & status
    if (tx.lent_parent_tx_id) {
      await syncLentParentLoan(db, tx.lent_parent_tx_id);
    }
  });

  for (const uri of imagesToDelete) {
    await deleteReceiptImageIfLocal(uri);
  }
}

export async function updateTransactionImageUri(
  id: string,
  imageUri: string
): Promise<void> {
  const db = await getDatabase();
  const safeImageUri = sanitizeLocalReceiptUri(imageUri);
  const prevUri = await runSerializedWrite(async () => {
    const prev = await db.getFirstAsync<{ image_uri?: string }>(
      'SELECT image_uri FROM transactions WHERE id = ?',
      id
    );
    await db.runAsync('UPDATE transactions SET image_uri = ? WHERE id = ?', safeImageUri, id);
    return prev?.image_uri || '';
  });
  if (prevUri && prevUri !== safeImageUri) {
    await deleteReceiptImageIfLocal(prevUri);
  }
}

export async function deleteTransactionsBatch(
  ids: string[]
): Promise<{ deletedCount: number; skippedCount: number }> {
  if (!ids || ids.length === 0) return { deletedCount: 0, skippedCount: 0 };
  const uniqueIds = Array.from(new Set(ids));
  const db = await getDatabase();
  const imagesToDelete: string[] = [];
  let deletedCount = 0;
  const skippedIds = new Set<string>();

  await withSerializedTransaction(db, async () => {
    const processedIds = new Set<string>();
    const parentsToSync = new Set<string>();

    // Fetch all rows upfront so expenses can revert (+) before incomes (-) on shared pockets
    const candidateRows: {
      id: string;
      wallet_id: string;
      pocket_id: string;
      type: TransactionType;
      amount: number;
      image_uri?: string;
      transfer_pair_id?: string;
      is_lent?: number;
      lent_parent_tx_id?: string;
      deleted_wallet_name?: string;
      deleted_pocket_name?: string;
    }[] = [];

    for (const id of uniqueIds) {
      const tx = await db.getFirstAsync<typeof candidateRows[number]>(
        'SELECT id, wallet_id, pocket_id, type, amount, image_uri, transfer_pair_id, is_lent, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
        id
      );
      if (!tx) continue;
      if (tx.deleted_wallet_name || tx.deleted_pocket_name) {
        skippedIds.add(tx.id);
        continue;
      }
      candidateRows.push(tx);
    }

    // Revert expenses first (adding balance back) so deleting matching income + expense in one pocket succeeds
    candidateRows.sort((a, b) => {
      if (a.type === b.type) return 0;
      return a.type === 'expense' ? -1 : 1;
    });

    const rowsToDelete: {
      id: string;
      wallet_id: string;
      pocket_id: string;
      type: TransactionType;
      amount: number;
      image_uri?: string;
    }[] = [];

    const addRowToDelete = (row: typeof rowsToDelete[number]) => {
      if (processedIds.has(row.id)) return;
      processedIds.add(row.id);
      rowsToDelete.push(row);
    };

    for (const tx of candidateRows) {
      if (processedIds.has(tx.id)) continue;

      let pairedTx: typeof tx | null = null;
      if (tx.transfer_pair_id) {
        pairedTx = await db.getFirstAsync<typeof tx>(
          'SELECT id, wallet_id, pocket_id, type, amount, image_uri, transfer_pair_id, is_lent, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
          tx.transfer_pair_id
        );
        if (pairedTx && (pairedTx.deleted_wallet_name || pairedTx.deleted_pocket_name)) {
          skippedIds.add(tx.id);
          continue;
        }
      }

      if (tx.lent_parent_tx_id) {
        const parentLoan = await db.getFirstAsync<{
          deleted_wallet_name?: string;
          deleted_pocket_name?: string;
        }>(
          'SELECT deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
          tx.lent_parent_tx_id
        );
        if (parentLoan && (parentLoan.deleted_wallet_name || parentLoan.deleted_pocket_name)) {
          skippedIds.add(tx.id);
          continue;
        }
        parentsToSync.add(tx.lent_parent_tx_id);
      }

      if (tx.is_lent) {
        const childRepayments = await db.getAllAsync<{
          id: string;
          wallet_id: string;
          pocket_id: string;
          type: TransactionType;
          amount: number;
          image_uri?: string;
          deleted_wallet_name?: string;
          deleted_pocket_name?: string;
        }>(
          'SELECT id, wallet_id, pocket_id, type, amount, image_uri, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE lent_parent_tx_id = ?',
          tx.id
        );
        if (childRepayments.some((c) => Boolean(c.deleted_wallet_name || c.deleted_pocket_name))) {
          skippedIds.add(tx.id);
          continue;
        }
        for (const child of childRepayments) {
          addRowToDelete(child);
        }
      }

      if (pairedTx) {
        addRowToDelete(pairedTx);
      }
      addRowToDelete(tx);
    }

    if (rowsToDelete.length === 0) return;

    // Apply all balance reversals together against net post-delete balances
    await applyBalanceDeltasBatch(
      db,
      rowsToDelete.map((targetTx) => ({
        walletId: targetTx.wallet_id,
        pocketId: targetTx.pocket_id || '',
        delta: targetTx.type === 'expense' ? targetTx.amount : -targetTx.amount,
      }))
    );

    for (const targetTx of rowsToDelete) {
      await db.runAsync('DELETE FROM transaction_items WHERE transaction_id = ?', targetTx.id);
      await db.runAsync('DELETE FROM transactions WHERE id = ?', targetTx.id);
      deletedCount += 1;
      if (targetTx.image_uri) {
        imagesToDelete.push(targetTx.image_uri);
      }
    }

    // Recalculate parent loans affected by deleted repayments (skip any parent that was also deleted)
    for (const parentId of parentsToSync) {
      if (!processedIds.has(parentId)) {
        await syncLentParentLoan(db, parentId);
      }
    }
  });

  for (const uri of imagesToDelete) {
    await deleteReceiptImageIfLocal(uri);
  }

  return { deletedCount, skippedCount: skippedIds.size };
}

/**
 * Atomically renames `merchant_name` across multiple regular (income/expense) transactions,
 * including archived transactions from deleted accounts/pockets (only `merchant_name` is
 * modified; amounts and balances are never touched). Strictly skips internal paired transfers.
 */
export async function updateTransactionsMerchantBatch(
  ids: string[],
  newMerchantName: string
): Promise<number> {
  const trimmed = String(newMerchantName || '').trim().slice(0, 50);
  if (!ids || ids.length === 0 || !trimmed) return 0;

  const db = await getDatabase();
  let updatedCount = 0;

  await withSerializedTransaction(db, async () => {
    for (const id of ids) {
      const result = await db.runAsync(
        `UPDATE transactions
         SET merchant_name = ?
         WHERE id = ?
           AND transfer_pair_id IS NULL
           AND LOWER(TRIM(COALESCE(category, ''))) != 'transfer'
           AND LOWER(TRIM(COALESCE(payment_method, ''))) != 'transfer'`,
        trimmed,
        id
      );
      updatedCount += Number(result?.changes) || 0;
    }
  });

  return updatedCount;
}

export interface UpdateTransactionParams {
  walletId: string;
  pocketId: string;
  merchantName: string;
  category: string;
  type: TransactionType;
  amount: number;
  currency: CurrencyType;
  taxAmount?: number;
  discountAmount?: number;
  timestamp: string;
  paymentMethod: string;
  notes?: string;
  isLent?: boolean;
  lentTo?: string;
  lentRepaidAmount?: number;
  lentStatus?: LentStatus;
}

/**
 * Atomically recalculates and synchronizes the total repaid amount and lent status
 * of a parent loan transaction directly from the SQL sum of its child repayments.
 */
export async function syncLentParentLoan(db: SQLite.SQLiteDatabase, parentTxId: string): Promise<void> {
  if (!parentTxId) return;
  const parent = await db.getFirstAsync<{
    id: string;
    amount: number;
    currency: CurrencyType;
  }>('SELECT id, amount, currency FROM transactions WHERE id = ?', parentTxId);

  if (!parent) return;

  const expectedRepaymentType: TransactionType = 'expense';
  const parentRow = await db.getFirstAsync<{ type: TransactionType }>(
    'SELECT type FROM transactions WHERE id = ?',
    parentTxId
  );
  const childType = parentRow?.type === 'income' ? expectedRepaymentType : 'income';

  const sumResult = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE lent_parent_tx_id = ? AND type = ?',
    parent.id,
    childType
  );

  const curr = parent.currency || 'IDR';
  const totalRepaid = roundForCurrency(Math.max(0, Number(sumResult?.total) || 0), curr);
  const epsilon = curr === 'USD' ? 0.001 : 0;
  const newStatus: LentStatus =
    totalRepaid <= 0
      ? 'unsettled'
      : totalRepaid >= parent.amount - epsilon
      ? 'settled'
      : 'partial';

  await db.runAsync(
    'UPDATE transactions SET lent_repaid_amount = ?, lent_status = ? WHERE id = ?',
    totalRepaid,
    newStatus,
    parent.id
  );
}

export async function updateTransaction(
  id: string,
  updates: UpdateTransactionParams
): Promise<void> {
  if (!Number.isFinite(updates.amount) || updates.amount <= 0) {
    throw new Error('Transaction amount must be greater than zero.');
  }
  if (isReservedTransferCategory(updates.category)) {
    throw new Error(
      '"Transfer" is reserved for internal account transfers and cannot be assigned to a regular transaction.'
    );
  }
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const oldTx = await db.getFirstAsync<{
      wallet_id: string;
      pocket_id: string;
      type: TransactionType;
      amount: number;
      currency?: CurrencyType;
      merchant_name?: string;
      category?: string;
      transfer_pair_id?: string;
      investment_asset_id?: string;
      is_lent?: number;
      lent_repaid_amount?: number;
      lent_status?: string;
      lent_parent_tx_id?: string;
      deleted_wallet_name?: string;
      deleted_pocket_name?: string;
    }>(
      'SELECT wallet_id, pocket_id, type, amount, currency, merchant_name, category, transfer_pair_id, investment_asset_id, is_lent, lent_repaid_amount, lent_status, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
      id
    );

    if (!oldTx) {
      throw new Error('Transaction not found');
    }
    if (oldTx.deleted_wallet_name || oldTx.deleted_pocket_name) {
      throw new Error('This archived transaction belongs to a deleted account or pocket and cannot be modified.');
    }
    if (oldTx.investment_asset_id) {
      const mName = (oldTx.merchant_name || '').trim();
      const isDepositEntry =
        /^(Place|Disburse|Early Break)\s+/i.test(mName) ||
        /^Interest\s*·\s*/i.test(mName) ||
        (oldTx.category || '').trim().toLowerCase() === 'interest';
      throw new Error(
        isDepositEntry
          ? 'Time deposit entries cannot be edited directly. Delete this entry or update the deposit in Portfolio.'
          : 'Investment trade entries cannot be edited directly. Delete the entry or edit the asset in Portfolio.'
      );
    }
    if (oldTx.transfer_pair_id) {
      throw new Error('Paired transfer records must be edited via Edit Transfer.');
    }

    const targetWallet = await db.getFirstAsync<{ id: string; currency: CurrencyType }>(
      'SELECT id, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      updates.walletId
    );
    if (!targetWallet) {
      throw new Error('Target account not found. Please select an active account.');
    }
    const targetCurrency: CurrencyType = targetWallet.currency === 'USD' ? 'USD' : 'IDR';
    if (updates.currency && updates.currency !== targetCurrency) {
      throw new Error(
        `Transaction currency (${updates.currency}) must match the selected account currency (${targetCurrency}).`
      );
    }
    const safeAmount = roundForCurrency(updates.amount, targetCurrency);
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      throw new Error('Transaction amount must be greater than zero.');
    }
    const safeTax = roundForCurrency(
      Number.isFinite(updates.taxAmount) && (updates.taxAmount ?? 0) >= 0 ? (updates.taxAmount ?? 0) : 0,
      targetCurrency
    );
    const safeDiscount = roundForCurrency(
      Number.isFinite(updates.discountAmount) && (updates.discountAmount ?? 0) >= 0 ? (updates.discountAmount ?? 0) : 0,
      targetCurrency
    );

    const requestedIsLent = updates.isLent ?? Boolean(oldTx.is_lent);
    let finalType = updates.type;
    let finalIsLent = requestedIsLent;
    let hasChildRepayments = false;

    // Protect parent loan <-> child repayment structural integrity
    if (oldTx.lent_parent_tx_id) {
      const parentLoan = await db.getFirstAsync<{
        id: string;
        type: TransactionType;
        amount: number;
        currency: CurrencyType;
        deleted_wallet_name?: string;
        deleted_pocket_name?: string;
      }>(
        'SELECT id, type, amount, currency, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
        oldTx.lent_parent_tx_id
      );
      if (parentLoan) {
        if (parentLoan.deleted_wallet_name || parentLoan.deleted_pocket_name) {
          throw new Error('This repayment settles an archived loan on a deleted account and cannot be edited.');
        }
        const expectedChildType: TransactionType = parentLoan.type === 'income' ? 'expense' : 'income';
        if (updates.type !== expectedChildType) {
          throw new Error('Cannot flip Expense/Income type on a repayment linked to a loan.');
        }
        finalType = expectedChildType;
        finalIsLent = false;

        const otherSumRow = await db.getFirstAsync<{ total: number }>(
          'SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE lent_parent_tx_id = ? AND id != ? AND type = ?',
          parentLoan.id,
          id,
          expectedChildType
        );
        const otherSum = roundForCurrency(Number(otherSumRow?.total) || 0, parentLoan.currency || 'IDR');
        const newSum = roundForCurrency(otherSum + safeAmount, parentLoan.currency || 'IDR');
        const eps = parentLoan.currency === 'USD' ? 0.001 : 0;
        if (newSum > parentLoan.amount + eps) {
          throw new Error('Total repayments cannot exceed the original loan amount.');
        }
      }
    } else if (oldTx.is_lent) {
      const childSummary = await db.getFirstAsync<{ count: number; total: number }>(
        'SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total FROM transactions WHERE lent_parent_tx_id = ?',
        id
      );
      const childCount = Number(childSummary?.count) || 0;
      hasChildRepayments = childCount > 0;
      const repaidSum = roundForCurrency(Number(childSummary?.total) || 0, targetCurrency);
      if (childCount > 0) {
        if (!requestedIsLent) {
          throw new Error('Cannot turn off Lent / Borrowed status while repayments exist. Delete the repayment records first.');
        }
        if (updates.type !== oldTx.type) {
          throw new Error('Cannot change Expense/Income type while repayments are recorded.');
        }
        const eps = targetCurrency === 'USD' ? 0.001 : 0;
        if (safeAmount + eps < repaidSum) {
          throw new Error('Loan amount cannot be less than the total already repaid.');
        }
      }
    }

    // 1 & 2. Revert previous leg and apply new leg atomically against net final balances
    const revertDelta = oldTx.type === 'expense' ? oldTx.amount : -oldTx.amount;
    const newDelta = finalType === 'expense' ? -safeAmount : safeAmount;
    await applyBalanceDeltasBatch(db, [
      { walletId: oldTx.wallet_id, pocketId: oldTx.pocket_id || '', delta: revertDelta },
      { walletId: updates.walletId, pocketId: updates.pocketId || '', delta: newDelta },
    ]);

    // 3. Compute lent status & repaid amount
    const oldRepaid = Number(oldTx.lent_repaid_amount) || 0;
    const rawRepaid = updates.lentRepaidAmount !== undefined ? updates.lentRepaidAmount : oldRepaid;
    const repaidAmount = roundForCurrency(
      Math.max(0, Math.min(Number.isFinite(rawRepaid) ? rawRepaid : 0, safeAmount)),
      targetCurrency
    );
    const isLent = finalIsLent;
    const eps = targetCurrency === 'USD' ? 0.001 : 0;
    const computedStatus: LentStatus = isLent
      ? (repaidAmount >= safeAmount - eps ? 'settled' : (repaidAmount > 0 ? 'partial' : 'unsettled'))
      : 'settled';

    // 4. Update the transaction row
    await db.runAsync(
      `UPDATE transactions SET
         wallet_id = ?,
         pocket_id = ?,
         merchant_name = ?,
         category = ?,
         type = ?,
         amount = ?,
         currency = ?,
         tax_amount = ?,
         discount_amount = ?,
         timestamp = ?,
         payment_method = ?,
         notes = ?,
         is_lent = ?,
         lent_to = ?,
         lent_repaid_amount = ?,
         lent_status = ?
       WHERE id = ?`,
      updates.walletId,
      updates.pocketId || '',
      updates.merchantName.trim(),
      updates.category,
      finalType,
      safeAmount,
      targetCurrency,
      safeTax,
      safeDiscount,
      updates.timestamp,
      updates.paymentMethod,
      updates.notes || '',
      isLent ? 1 : 0,
      isLent ? (updates.lentTo || '') : '',
      isLent ? repaidAmount : 0,
      computedStatus,
      id
    );

    // 5. If this transaction is a repayment for a parent loan, recalculate the parent loan's repaid amount & status
    if (oldTx.lent_parent_tx_id) {
      await syncLentParentLoan(db, oldTx.lent_parent_tx_id);
    }

    // 6. If this transaction itself is a lent loan with child repayments (or no manual override), synchronize from child records
    if (isLent && (hasChildRepayments || updates.lentRepaidAmount === undefined)) {
      await syncLentParentLoan(db, id);
    }
  });
}

export interface RecordLentRepaymentParams {
  parentTxId: string;
  walletId: string;
  amount: number;
  timestamp?: string;
  paymentMethod?: string;
  notes?: string;
}

export async function recordLentRepayment(params: RecordLentRepaymentParams): Promise<string> {
  const db = await getDatabase();
  const repaymentTxId = 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  await withSerializedTransaction(db, async () => {
    const parent = await db.getFirstAsync<{
      id: string;
      type: TransactionType;
      amount: number;
      currency: CurrencyType;
      merchant_name: string;
      is_lent?: number;
      lent_to: string;
      lent_repaid_amount: number;
      lent_status: string;
      deleted_wallet_name?: string;
      deleted_pocket_name?: string;
    }>(
      'SELECT id, type, amount, currency, merchant_name, is_lent, lent_to, lent_repaid_amount, lent_status, deleted_wallet_name, deleted_pocket_name FROM transactions WHERE id = ?',
      params.parentTxId
    );

    if (!parent || !parent.is_lent) {
      throw new Error('Original loan transaction was not found.');
    }
    if (parent.deleted_wallet_name || parent.deleted_pocket_name) {
      throw new Error('Cannot record repayments on an archived loan from a deleted account.');
    }

    const isBorrowed = parent.type === 'income';
    const curr = parent.currency || 'IDR';
    const roundedPayment = roundForCurrency(params.amount, curr);
    const currentRepaid = Number(parent.lent_repaid_amount) || 0;
    const remainingDue = roundForCurrency(Math.max(0, parent.amount - currentRepaid), curr);
    const epsilon = curr === 'USD' ? 0.0001 : 0;
    if (roundedPayment <= 0) {
      throw new Error('Repayment amount must be greater than zero.');
    }
    if (roundedPayment > remainingDue + epsilon) {
      throw new Error('Repayment amount cannot exceed remaining balance.');
    }

    // 1. Validate target wallet exists, matches currency, and has sufficient unallocated Main Balance if paying debt
    const targetWallet = await db.getFirstAsync<{ id: string; balance: number; currency: CurrencyType }>(
      'SELECT id, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      params.walletId
    );
    if (!targetWallet) {
      throw new Error('Selected account not found.');
    }
    if ((targetWallet.currency || 'IDR') !== curr) {
      throw new Error(`Selected account currency must match the loan currency (${curr}).`);
    }
    if (isBorrowed) {
      const allocatedRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) AS total FROM pockets WHERE wallet_id = ?',
        params.walletId
      );
      const allocatedSum = Number(allocatedRow?.total) || 0;
      const availableUnallocated = roundForCurrency(
        Math.max(0, targetWallet.balance - allocatedSum),
        curr
      );
      if (availableUnallocated < roundedPayment - 1e-9) {
        throw new InsufficientFundsError(
          'account',
          availableUnallocated,
          allocatedSum > 0
            ? 'Insufficient unallocated Main Balance to pay this debt (some funds are reserved in pockets).'
            : 'Selected account does not have enough balance to pay this debt.'
        );
      }
    }

    // 2. Insert child repayment transaction (expense if paying back borrowed debt; income if receiving lent repayment)
    const counterparty = (parent.lent_to || '').trim() || parent.merchant_name;
    const txTimestamp = params.timestamp || new Date().toISOString();
    const txNotes =
      params.notes?.trim() ||
      (isBorrowed
        ? `Debt repayment to ${counterparty}`
        : `Repayment for lent to ${counterparty}`);
    const childMerchantName = isBorrowed
      ? `Debt Repayment: ${counterparty}`
      : `Repayment: ${counterparty}`;
    const childCategory = isBorrowed ? 'Bills & Utilities' : 'Allowance';
    const childType: TransactionType = isBorrowed ? 'expense' : 'income';

    await db.runAsync(
      `INSERT INTO transactions
       (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, is_lent, lent_to, lent_repaid_amount, lent_status, lent_parent_tx_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      repaymentTxId,
      params.walletId,
      '',
      childMerchantName,
      childCategory,
      childType,
      roundedPayment,
      curr,
      0,
      0,
      txTimestamp,
      params.paymentMethod || 'Bank Transfer',
      txNotes,
      '',
      0,
      '',
      0,
      'settled',
      parent.id
    );

    // 3. Update wallet balance while protecting any allocated pocket reserves
    const walletDelta = isBorrowed ? -roundedPayment : roundedPayment;
    await applyTransactionBalanceDelta(db, params.walletId, '', walletDelta);

    // 4. Atomically recalculate and sync parent loan status and repaid sum
    await syncLentParentLoan(db, parent.id);
  });

  return repaymentTxId;
}

export async function getLentRepayments(parentTxId: string): Promise<Transaction[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM transactions WHERE lent_parent_tx_id = ? ORDER BY timestamp DESC',
    parentTxId
  );
  if (rows.length === 0) return [];

  return rows.map((r) => ({
    id: r.id,
    walletId: r.wallet_id,
    pocketId: r.pocket_id || '',
    merchantName: r.merchant_name,
    category: r.category,
    type: r.type as TransactionType,
    amount: r.amount,
    currency: (r.currency as CurrencyType) || 'IDR',
    taxAmount: r.tax_amount,
    discountAmount: r.discount_amount,
    timestamp: r.timestamp,
    paymentMethod: r.payment_method,
    notes: r.notes,
    imageUri: r.image_uri,
    transferPairId: r.transfer_pair_id || undefined,
    exchangeRate: r.exchange_rate ? Number(r.exchange_rate) : undefined,
    isLent: Boolean(r.is_lent),
    lentTo: r.lent_to || '',
    lentRepaidAmount: Number(r.lent_repaid_amount) || 0,
    lentStatus: (r.lent_status || 'settled') as LentStatus,
    lentParentTxId: r.lent_parent_tx_id || undefined,
    deletedWalletName: r.deleted_wallet_name || undefined,
    deletedPocketName: r.deleted_pocket_name || undefined,
  }));
}

export interface TransferFundsParams {
  fromWalletId: string;
  toWalletId: string;
  fromPocketId?: string;
  toPocketId?: string;
  amount: number;
  currency: CurrencyType;
  targetAmount?: number;
  exchangeRate?: number;
  timestamp?: string;
  notes?: string;
}

// Atomically transfer funds between two accounts (supports multi-currency with FX conversion and optional pockets)
export async function transferFunds(
  params: TransferFundsParams
): Promise<{ outTxId: string; inTxId: string }> {
  const db = await getDatabase();
  const { fromWalletId, toWalletId, fromPocketId, toPocketId, amount, notes } = params;

  if (!fromWalletId || !toWalletId) {
    throw new Error('Both source and destination accounts are required.');
  }
  const isSameWallet = fromWalletId === toWalletId;
  if (isSameWallet && (fromPocketId || '') === (toPocketId || '')) {
    throw new Error('Source and destination must be different.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Transfer amount must be greater than zero.');
  }

  const outTxId = 'tx_tr_out_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const inTxId = 'tx_tr_in_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const txTimestamp = params.timestamp || new Date().toISOString();

  await withSerializedTransaction(db, async () => {
    const fromWallet = await db.getFirstAsync<any>(
      'SELECT * FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      fromWalletId
    );
    const toWallet = await db.getFirstAsync<any>(
      'SELECT * FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      toWalletId
    );

    if (!fromWallet) throw new Error('Source account not found.');
    if (!toWallet) throw new Error('Destination account not found.');

    const fromCurrency: CurrencyType = fromWallet.currency === 'USD' ? 'USD' : 'IDR';
    const toCurrency: CurrencyType = toWallet.currency === 'USD' ? 'USD' : 'IDR';
    const safeAmount = roundForCurrency(amount, fromCurrency);
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      throw new Error('Transfer amount must be greater than zero.');
    }

    let sourcePocket: any = null;
    if (fromPocketId) {
      sourcePocket = await db.getFirstAsync<any>(
        'SELECT * FROM pockets WHERE id = ? AND wallet_id = ?',
        fromPocketId,
        fromWalletId
      );
      if (!sourcePocket) throw new Error('Selected source pocket not found.');
      if (sourcePocket.balance + 0.005 < safeAmount) {
        throw new InsufficientFundsError(
          'pocket',
          Math.max(Number(sourcePocket.balance) || 0, 0),
          `Insufficient balance in pocket "${sourcePocket.name}".`
        );
      }
    } else {
      const allocatedRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) as total FROM pockets WHERE wallet_id = ?',
        fromWalletId
      );
      const allocated = allocatedRow ? Number(allocatedRow.total) || 0 : 0;
      const unallocated = Math.max(fromWallet.balance - allocated, 0);
      if (allocated > 0 && unallocated + 0.005 < safeAmount) {
        throw new InsufficientFundsError(
          'allocate',
          unallocated,
          `Insufficient unallocated balance in ${fromWallet.name}. Release pocket funds first.`
        );
      }
    }

    if (fromWallet.balance + 0.005 < safeAmount) {
      throw new InsufficientFundsError(
        'account',
        Math.max(Number(fromWallet.balance) || 0, 0),
        `Insufficient balance in ${fromWallet.name}.`
      );
    }

    let targetPocket: any = null;
    if (toPocketId) {
      targetPocket = await db.getFirstAsync<any>(
        'SELECT * FROM pockets WHERE id = ? AND wallet_id = ?',
        toPocketId,
        toWalletId
      );
      if (!targetPocket) throw new Error('Selected destination pocket not found.');
    }

    const isCrossCurrency = fromCurrency !== toCurrency;
    let finalTargetAmount = safeAmount;
    let appliedExchangeRate = 0;

    if (isCrossCurrency) {
      if (
        params.exchangeRate !== undefined &&
        (!Number.isFinite(params.exchangeRate) || params.exchangeRate <= 0 || params.exchangeRate > 1e9)
      ) {
        throw new Error('That exchange rate looks invalid. Please check the rate value.');
      }
      const hasExplicitRate =
        typeof params.exchangeRate === 'number' &&
        Number.isFinite(params.exchangeRate) &&
        params.exchangeRate > 0;
      const hasExplicitTarget =
        typeof params.targetAmount === 'number' &&
        Number.isFinite(params.targetAmount) &&
        params.targetAmount > 0;

      if (hasExplicitTarget) {
        finalTargetAmount = roundForCurrency(params.targetAmount as number, toCurrency);
        if (hasExplicitRate) {
          appliedExchangeRate = params.exchangeRate as number;
        } else if (finalTargetAmount > 0) {
          const impliedRate =
            fromCurrency === 'USD' && toCurrency === 'IDR'
              ? finalTargetAmount / safeAmount
              : safeAmount / finalTargetAmount;
          appliedExchangeRate =
            Number.isFinite(impliedRate) && impliedRate > 0
              ? Math.round(impliedRate * 100) / 100
              : 16000;
        } else {
          appliedExchangeRate = 16000;
        }
      } else {
        const rate = hasExplicitRate ? (params.exchangeRate as number) : 16000;
        appliedExchangeRate = rate;
        if (fromCurrency === 'USD' && toCurrency === 'IDR') {
          finalTargetAmount = Math.round(safeAmount * rate);
        } else if (fromCurrency === 'IDR' && toCurrency === 'USD') {
          finalTargetAmount = Math.round((safeAmount / rate) * 100) / 100;
        }
      }
      if (!finalTargetAmount || finalTargetAmount <= 0) {
        throw new Error('Converted amount is too small (rounds to 0). Please increase the transfer amount.');
      }
    }

    // Atomically debit source & credit destination with rounded balances and invariant validation
    await applyBalanceDeltasBatch(
      db,
      [
        { walletId: fromWalletId, pocketId: sourcePocket ? sourcePocket.id : '', delta: -safeAmount },
        { walletId: toWalletId, pocketId: targetPocket ? targetPocket.id : '', delta: finalTargetAmount },
      ],
      { disallowNegativeWalletIds: [fromWalletId] }
    );

    const cleanUserNote = notes ? notes.trim() : '';
    const transferTitle = isSameWallet
      ? `${fromWallet.name}: ${sourcePocket ? sourcePocket.name : 'Main Balance'} to ${
          targetPocket ? targetPocket.name : 'Main Balance'
        }`
      : `${fromWallet.name} to ${toWallet.name}`;

    // Record outgoing transaction
    await db.runAsync(
      `INSERT INTO transactions
       (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate)
       VALUES (?, ?, ?, ?, 'Transfer', 'expense', ?, ?, 0, 0, ?, 'Transfer', ?, '', ?, ?)`,
      outTxId,
      fromWalletId,
      sourcePocket ? sourcePocket.id : '',
      transferTitle,
      safeAmount,
      fromCurrency,
      txTimestamp,
      cleanUserNote,
      inTxId,
      appliedExchangeRate
    );

    // Record incoming transaction
    await db.runAsync(
      `INSERT INTO transactions
       (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate)
       VALUES (?, ?, ?, ?, 'Transfer', 'income', ?, ?, 0, 0, ?, 'Transfer', ?, '', ?, ?)`,
      inTxId,
      toWalletId,
      targetPocket ? targetPocket.id : '',
      transferTitle,
      finalTargetAmount,
      toCurrency,
      txTimestamp,
      cleanUserNote,
      outTxId,
      appliedExchangeRate
    );
  });

  return { outTxId, inTxId };
}

export interface UpdateTransferFundsParams {
  txId: string;
  fromWalletId: string;
  toWalletId: string;
  fromPocketId?: string;
  toPocketId?: string;
  amount: number;
  targetAmount?: number;
  exchangeRate?: number;
  notes?: string;
}

export async function updateTransferFunds(params: UpdateTransferFundsParams): Promise<void> {
  const db = await getDatabase();
  const { txId, fromWalletId, toWalletId, fromPocketId, toPocketId, amount, notes } = params;

  if (!fromWalletId || !toWalletId) {
    throw new Error('Both source and destination accounts are required.');
  }
  const isSameWallet = fromWalletId === toWalletId;
  if (isSameWallet && (fromPocketId || '') === (toPocketId || '')) {
    throw new Error('Source and destination must be different.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Transfer amount must be greater than zero.');
  }

  await withSerializedTransaction(db, async () => {
    const clickedRow = await db.getFirstAsync<any>(
      'SELECT * FROM transactions WHERE id = ?',
      txId
    );
    if (!clickedRow) throw new Error('Transfer transaction not found.');
    if (clickedRow.deleted_wallet_name || clickedRow.deleted_pocket_name) {
      throw new Error('Archived transfer records cannot be modified.');
    }

    const pairedRow = clickedRow.transfer_pair_id
      ? await db.getFirstAsync<any>(
          'SELECT * FROM transactions WHERE id = ?',
          clickedRow.transfer_pair_id
        )
      : null;

    if (!pairedRow) {
      throw new Error('Paired transfer record not found.');
    }
    if (pairedRow.deleted_wallet_name || pairedRow.deleted_pocket_name) {
      throw new Error('This transfer involves a deleted account or pocket and cannot be modified.');
    }

    const oldOutTx = clickedRow.type === 'expense' ? clickedRow : pairedRow;
    const oldInTx = clickedRow.type === 'income' ? clickedRow : pairedRow;

    // 1. Validate new source & destination accounts and pockets exist
    const fromWallet = await db.getFirstAsync<any>(
      'SELECT * FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      fromWalletId
    );
    const toWallet = await db.getFirstAsync<any>(
      'SELECT * FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      toWalletId
    );
    if (!fromWallet) throw new Error('Source account not found.');
    if (!toWallet) throw new Error('Destination account not found.');

    const fromCurrency: CurrencyType = fromWallet.currency === 'USD' ? 'USD' : 'IDR';
    const toCurrency: CurrencyType = toWallet.currency === 'USD' ? 'USD' : 'IDR';
    const safeAmount = roundForCurrency(amount, fromCurrency);
    if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
      throw new Error('Transfer amount must be greater than zero.');
    }

    let sourcePocket: any = null;
    if (fromPocketId) {
      sourcePocket = await db.getFirstAsync<any>(
        'SELECT * FROM pockets WHERE id = ? AND wallet_id = ?',
        fromPocketId,
        fromWalletId
      );
      if (!sourcePocket) throw new Error('Selected source pocket not found.');
    }

    let targetPocket: any = null;
    if (toPocketId) {
      targetPocket = await db.getFirstAsync<any>(
        'SELECT * FROM pockets WHERE id = ? AND wallet_id = ?',
        toPocketId,
        toWalletId
      );
      if (!targetPocket) throw new Error('Selected destination pocket not found.');
    }

    const isCrossCurrency = fromCurrency !== toCurrency;
    let finalTargetAmount = safeAmount;
    let appliedExchangeRate = 0;

    if (isCrossCurrency) {
      if (
        params.exchangeRate !== undefined &&
        (!Number.isFinite(params.exchangeRate) || params.exchangeRate <= 0 || params.exchangeRate > 1e9)
      ) {
        throw new Error('That exchange rate looks invalid. Please check the rate value.');
      }
      const hasExplicitRate =
        typeof params.exchangeRate === 'number' &&
        Number.isFinite(params.exchangeRate) &&
        params.exchangeRate > 0;
      const hasExplicitTarget =
        typeof params.targetAmount === 'number' &&
        Number.isFinite(params.targetAmount) &&
        params.targetAmount > 0;

      if (hasExplicitTarget) {
        finalTargetAmount = roundForCurrency(params.targetAmount as number, toCurrency);
        if (hasExplicitRate) {
          appliedExchangeRate = params.exchangeRate as number;
        } else if (finalTargetAmount > 0) {
          const impliedRate =
            fromCurrency === 'USD' && toCurrency === 'IDR'
              ? finalTargetAmount / safeAmount
              : safeAmount / finalTargetAmount;
          appliedExchangeRate =
            Number.isFinite(impliedRate) && impliedRate > 0
              ? Math.round(impliedRate * 100) / 100
              : 16000;
        } else {
          appliedExchangeRate = 16000;
        }
      } else {
        const rate = hasExplicitRate ? (params.exchangeRate as number) : 16000;
        appliedExchangeRate = rate;
        if (fromCurrency === 'USD' && toCurrency === 'IDR') {
          finalTargetAmount = Math.round(safeAmount * rate);
        } else if (fromCurrency === 'IDR' && toCurrency === 'USD') {
          finalTargetAmount = Math.round((safeAmount / rate) * 100) / 100;
        }
      }
      if (!finalTargetAmount || finalTargetAmount <= 0) {
        throw new Error('Converted amount is too small (rounds to 0). Please increase the transfer amount.');
      }
    }

    // 2 & 3. Revert old legs and apply new legs atomically against FINAL net balances
    // (prevents false InsufficientFundsError when editing notes or adjusting transfers with pockets)
    await applyBalanceDeltasBatch(
      db,
      [
        { walletId: oldOutTx.wallet_id, pocketId: oldOutTx.pocket_id || '', delta: oldOutTx.amount },
        { walletId: oldInTx.wallet_id, pocketId: oldInTx.pocket_id || '', delta: -oldInTx.amount },
        { walletId: fromWalletId, pocketId: sourcePocket ? sourcePocket.id : '', delta: -safeAmount },
        { walletId: toWalletId, pocketId: targetPocket ? targetPocket.id : '', delta: finalTargetAmount },
      ],
      { disallowNegativeWalletIds: [fromWalletId] }
    );

    const cleanUserNote = notes ? notes.trim() : '';
    const transferTitle = isSameWallet
      ? `${fromWallet.name}: ${sourcePocket ? sourcePocket.name : 'Main Balance'} to ${
          targetPocket ? targetPocket.name : 'Main Balance'
        }`
      : `${fromWallet.name} to ${toWallet.name}`;

    // 4. Update both transaction legs
    await db.runAsync(
      `UPDATE transactions SET
         wallet_id = ?,
         pocket_id = ?,
         merchant_name = ?,
         amount = ?,
         currency = ?,
         notes = ?,
         exchange_rate = ?
       WHERE id = ?`,
      fromWalletId,
      sourcePocket ? sourcePocket.id : '',
      transferTitle,
      safeAmount,
      fromCurrency,
      cleanUserNote,
      appliedExchangeRate,
      oldOutTx.id
    );

    await db.runAsync(
      `UPDATE transactions SET
         wallet_id = ?,
         pocket_id = ?,
         merchant_name = ?,
         amount = ?,
         currency = ?,
         notes = ?,
         exchange_rate = ?
       WHERE id = ?`,
      toWalletId,
      targetPocket ? targetPocket.id : '',
      transferTitle,
      finalTargetAmount,
      toCurrency,
      cleanUserNote,
      appliedExchangeRate,
      oldInTx.id
    );
  });
}

// App Settings Management
export async function getSetting(key: string, defaultValue: string = ''): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    key
  );
  return row ? row.value : defaultValue;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await runSerializedWrite(async () => {
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      key,
      value
    );
  });
}

export async function deleteSetting(key: string): Promise<void> {
  const db = await getDatabase();
  await runSerializedWrite(async () => {
    await db.runAsync('DELETE FROM app_settings WHERE key = ?', key);
  });
}

const SENSITIVE_OR_INTERNAL_SETTING_KEYS = new Set([
  '__pre_restore_snapshot',
  '__pre_restore_reason',
  'ai_disclosure_accepted',
  'app_lock_enabled',
  'app_lock_pin_hash',
  'app_lock_biometrics_enabled',
]);

function isExcludedBackupSetting(key: string): boolean {
  return (
    SENSITIVE_OR_INTERNAL_SETTING_KEYS.has(key) ||
    key.startsWith('app_lock_') ||
    key.startsWith('auto_backup_')
  );
}

// Budgeting & Spending Limits
// Budgets are stored per month so setting one month never rewrites another.
// The legacy global key is only read as a fallback for data created by older versions.
export function sanitizeBudgetNumber(raw: unknown, currency: CurrencyType): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > MAX_SAFE_SETTING_AMOUNT) return 0;
  return roundForCurrency(num, currency);
}

export function sanitizeCategoryBudgetsMap(
  raw: unknown,
  currency: CurrencyType
): CategoryBudgetsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const safeAcc: Record<string, number> = Object.create(null);
  for (const [k, v] of Object.entries(raw)) {
    const trimmed = k.trim();
    if (!trimmed || !isSafeObjectKey(trimmed) || isReservedTransferCategory(trimmed)) continue;
    const num = sanitizeBudgetNumber(v, currency);
    if (num > 0) {
      safeAcc[trimmed] = num;
    }
  }
  return Object.assign({}, safeAcc) as CategoryBudgetsMap;
}

export async function getMonthlyBudget(
  currency: CurrencyType,
  month?: string
): Promise<number> {
  const db = await getDatabase();
  let monthKey = month;
  if (!monthKey || monthKey === 'all') {
    const now = new Date();
    monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const catBudgets = await getCategoryBudgets(currency, monthKey);
  const catSum = Object.values(catBudgets).reduce((sum, val) => sum + (Number(val) || 0), 0);
  if (catSum > 0) {
    return roundForCurrency(Math.min(catSum, MAX_SAFE_SETTING_AMOUNT), currency);
  }

  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    `monthly_budget_${monthKey}_${currency}`
  );
  if (row) return sanitizeBudgetNumber(row.value, currency);

  const legacy = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    `monthly_budget_${currency}`
  );
  if (legacy) return sanitizeBudgetNumber(legacy.value, currency);
  return 0;
}

export async function clearAndSetMonthlyBudget(
  amount: number,
  currency: CurrencyType,
  month?: string
): Promise<void> {
  const db = await getDatabase();
  let monthKey = month;
  if (!monthKey || monthKey === 'all') {
    const now = new Date();
    monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const safeAmount = sanitizeBudgetNumber(amount, currency);
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      `category_budgets_${monthKey}_${currency}`,
      JSON.stringify({})
    );
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      `monthly_budget_${monthKey}_${currency}`,
      String(safeAmount)
    );
  });
}

export async function getCategoryBudgets(
  currency: CurrencyType,
  month?: string
): Promise<CategoryBudgetsMap> {
  let monthKey = month;
  if (!monthKey || monthKey === 'all') {
    const now = new Date();
    monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const raw = await getSetting(`category_budgets_${monthKey}_${currency}`, '');
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return sanitizeCategoryBudgetsMap(parsed, currency);
  } catch {
    return {};
  }
}

export async function setCategoryBudgets(
  budgets: CategoryBudgetsMap,
  currency: CurrencyType,
  month?: string
): Promise<{ categoryBudgets: CategoryBudgetsMap; totalBudget: number }> {
  const db = await getDatabase();
  let monthKey = month;
  if (!monthKey || monthKey === 'all') {
    const now = new Date();
    monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  const cleaned = sanitizeCategoryBudgetsMap(budgets, currency);
  const total = Object.values(cleaned).reduce((sum, val) => sum + val, 0);
  const roundedTotal = roundForCurrency(Math.min(total, MAX_SAFE_SETTING_AMOUNT), currency);
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      `category_budgets_${monthKey}_${currency}`,
      JSON.stringify(cleaned)
    );
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      `monthly_budget_${monthKey}_${currency}`,
      String(roundedTotal)
    );
  });
  return { categoryBudgets: cleaned, totalBudget: roundedTotal };
}

export async function getBillingCycleConfig(): Promise<BillingCycleConfig> {
  const [dayStr, adjustStr] = await Promise.all([
    getSetting('budget_cycle_day', String(DEFAULT_BILLING_CYCLE.startDay)),
    getSetting(
      'budget_cycle_weekend_adjust',
      DEFAULT_BILLING_CYCLE.adjustWeekendToFriday ? '1' : '0'
    ),
  ]);
  return normalizeBillingCycleConfig({
    startDay: parseInt(dayStr, 10),
    adjustWeekendToFriday: adjustStr !== '0',
  });
}

export async function setBillingCycleConfig(
  config: BillingCycleConfig
): Promise<BillingCycleConfig> {
  const db = await getDatabase();
  const normalized = normalizeBillingCycleConfig(config);
  await withSerializedTransaction(db, async () => {
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      'budget_cycle_day',
      String(normalized.startDay)
    );
    await db.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      'budget_cycle_weekend_adjust',
      normalized.adjustWeekendToFriday ? '1' : '0'
    );
  });
  return normalized;
}

// Liquidity & Asset Allocation Plans & Notes
export interface AllocationItem {
  id: string;
  label: string;
  amount: number;
}

export interface AllocationPlan {
  id: string;
  title: string;
  currency: CurrencyType;
  items: AllocationItem[];
}

export function sanitizeAllocationPlans(
  raw: unknown,
  currency: CurrencyType
): AllocationPlan[] {
  if (!Array.isArray(raw)) return [];
  const cleanPlans: AllocationPlan[] = [];
  for (const entry of raw.slice(0, 50)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    if (!id || !isSafeObjectKey(id)) continue;
    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 80)
        : 'Allocation Plan';
    const planCurrency: CurrencyType = obj.currency === 'USD' ? 'USD' : currency;
    const items: AllocationItem[] = [];
    if (Array.isArray(obj.items)) {
      for (const itemEntry of obj.items.slice(0, 100)) {
        if (!itemEntry || typeof itemEntry !== 'object' || Array.isArray(itemEntry)) continue;
        const itemObj = itemEntry as Record<string, unknown>;
        const itemId = typeof itemObj.id === 'string' ? itemObj.id.trim().slice(0, 120) : '';
        if (!itemId || !isSafeObjectKey(itemId)) continue;
        const label =
          typeof itemObj.label === 'string' ? itemObj.label.trim().slice(0, 100) : '';
        if (!label) continue;
        const rawAmount = Number(itemObj.amount);
        const amount =
          Number.isFinite(rawAmount) && rawAmount >= 0 && rawAmount <= MAX_SAFE_SETTING_AMOUNT
            ? roundForCurrency(rawAmount, planCurrency)
            : 0;
        items.push({ id: itemId, label, amount });
      }
    }
    cleanPlans.push({
      id,
      title,
      currency: planCurrency,
      items,
    });
  }
  return cleanPlans;
}

export async function getAllocationPlans(currency: CurrencyType): Promise<AllocationPlan[]> {
  const json = await getSetting(`allocation_plans_${currency}`, '');
  if (!json) {
    const legacyNote = await getSetting(`allocation_note_${currency}`, '');
    if (legacyNote && legacyNote.trim().length > 0) {
      return [
        {
          id: 'plan_initial',
          title: 'Primary Allocation',
          currency,
          items: [
            { id: 'item_1', label: legacyNote.trim(), amount: 0 },
          ],
        },
      ];
    }
    return [];
  }
  try {
    const parsed = JSON.parse(json);
    return sanitizeAllocationPlans(parsed, currency);
  } catch {
    return [];
  }
}

export async function saveAllocationPlans(
  plans: AllocationPlan[],
  currency: CurrencyType
): Promise<void> {
  const sanitized = sanitizeAllocationPlans(plans, currency);
  await setSetting(`allocation_plans_${currency}`, JSON.stringify(sanitized));
}

// Daily Routines / Recurring Transaction Bundles
export interface RoutineItem {
  id: string;
  merchantName: string;
  amount: number;
  type: TransactionType;
  category: string;
  walletId: string;
  pocketId?: string;
  paymentMethod: string;
  notes?: string;
}

export interface RoutineBundle {
  id: string;
  name: string;
  icon: string;
  activeDays: number[]; // 0=Sun..6=Sat
  items: RoutineItem[];
  lastRunDate?: string; // 'YYYY-MM-DD'
  runHistoryDates?: string[]; // recent logged 'YYYY-MM-DD' dates
  createdAt: string;
}

const DAILY_ROUTINES_KEY = 'daily_routines_v1';

export function sanitizeDailyRoutines(raw: unknown): RoutineBundle[] {
  if (!Array.isArray(raw)) return [];
  const clean: RoutineBundle[] = [];
  for (const r of raw.slice(0, 50)) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const obj = r as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 120) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
    if (!id || !name || !isSafeObjectKey(id) || !Array.isArray(obj.items)) continue;
    const rawItems: RoutineItem[] = [];
    const seenItemIds = new Set<string>();
    for (const it of obj.items.slice(0, 100)) {
      if (!it || typeof it !== 'object' || Array.isArray(it)) continue;
      const itemObj = it as Record<string, unknown>;
      const rawItemId = typeof itemObj.id === 'string' ? itemObj.id.trim().slice(0, 120) : '';
      const merchantName =
        typeof itemObj.merchantName === 'string'
          ? itemObj.merchantName.trim().slice(0, 120)
          : '';
      const walletId =
        typeof itemObj.walletId === 'string' ? itemObj.walletId.trim().slice(0, 120) : '';
      const amountNum = Number(itemObj.amount);
      if (
        !rawItemId ||
        !isSafeObjectKey(rawItemId) ||
        !merchantName ||
        !walletId ||
        !Number.isFinite(amountNum) ||
        amountNum <= 0 ||
        amountNum > MAX_SAFE_SETTING_AMOUNT
      ) {
        continue;
      }
      let itemId = rawItemId;
      if (seenItemIds.has(itemId)) {
        let suffix = 2;
        itemId = `${rawItemId.slice(0, 110)}__${suffix}`;
        while (seenItemIds.has(itemId)) {
          suffix += 1;
          itemId = `${rawItemId.slice(0, 110)}__${suffix}`;
        }
      }
      seenItemIds.add(itemId);
      const pocketId =
        typeof itemObj.pocketId === 'string' && itemObj.pocketId.trim()
          ? itemObj.pocketId.trim().slice(0, 120)
          : undefined;
      const notes =
        typeof itemObj.notes === 'string' && itemObj.notes.trim()
          ? itemObj.notes.trim().slice(0, 300)
          : undefined;
      rawItems.push({
        id: itemId,
        merchantName,
        amount: amountNum,
        type: itemObj.type === 'income' ? 'income' : 'expense',
        category:
          typeof itemObj.category === 'string' && itemObj.category.trim()
            ? itemObj.category.trim().slice(0, 60)
            : 'Others',
        walletId,
        ...(pocketId ? { pocketId } : {}),
        paymentMethod:
          typeof itemObj.paymentMethod === 'string' && itemObj.paymentMethod.trim()
            ? itemObj.paymentMethod.trim().slice(0, 60)
            : 'QRIS',
        ...(notes ? { notes } : {}),
      });
    }
    if (rawItems.length === 0) continue;
    const activeDays = Array.isArray(obj.activeDays)
      ? Array.from(
          new Set(
            obj.activeDays
              .map((d) => Number(d))
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          )
        )
      : [];
    const runHistoryDates = Array.isArray(obj.runHistoryDates)
      ? obj.runHistoryDates
          .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
          .map((d) => d.trim())
          .slice(0, 90)
      : undefined;
    const lastRunDate =
      typeof obj.lastRunDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastRunDate.trim())
        ? obj.lastRunDate.trim()
        : undefined;
    clean.push({
      id,
      name,
      icon: typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim().slice(0, 60) : 'Repeat',
      activeDays,
      items: rawItems,
      ...(lastRunDate ? { lastRunDate } : {}),
      ...(runHistoryDates ? { runHistoryDates } : {}),
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt.trim()
          ? obj.createdAt.trim().slice(0, 64)
          : new Date().toISOString(),
    });
  }
  return clean;
}

export async function getDailyRoutines(): Promise<RoutineBundle[]> {
  const json = await getSetting(DAILY_ROUTINES_KEY, '');
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return sanitizeDailyRoutines(parsed);
  } catch {
    return [];
  }
}

export async function saveDailyRoutines(routines: RoutineBundle[]): Promise<void> {
  await setSetting(DAILY_ROUTINES_KEY, JSON.stringify(sanitizeDailyRoutines(routines)));
}

export interface RunRoutineItemInput {
  merchantName: string;
  amount: number;
  type: TransactionType;
  category: string;
  walletId: string;
  pocketId?: string;
  paymentMethod: string;
  notes?: string;
  timestamp: string;
}

/**
 * Atomically logs all selected items from a Daily Routine bundle in a single
 * serialized SQLite transaction, enforcing wallet/pocket balance invariants and
 * recording the run date so "Done Today" reflects accurately.
 */
export async function runRoutineBundle(
  routineId: string,
  targetDateStr: string,
  selectedItems: RunRoutineItemInput[]
): Promise<{ insertedIds: string[]; updatedRoutines: RoutineBundle[] }> {
  if (!Array.isArray(selectedItems) || selectedItems.length === 0) {
    throw new Error('Select at least one routine item to record.');
  }

  const db = await getDatabase();
  return withSerializedTransaction(db, async () => {
    const walletCache = new Map<
      string,
      { id: string; currency: CurrencyType }
    >();

    const normalizedRows: {
      id: string;
      walletId: string;
      pocketId: string;
      merchantName: string;
      category: string;
      type: TransactionType;
      amount: number;
      currency: CurrencyType;
      timestamp: string;
      paymentMethod: string;
      notes: string;
    }[] = [];

    const baseTs = Date.now();
    for (let i = 0; i < selectedItems.length; i++) {
      const item = selectedItems[i];
      const merchant = String(item.merchantName || '').trim();
      if (!merchant) {
        throw new Error('Every routine item must have a name.');
      }
      if (isReservedTransferCategory(item.category)) {
        throw new Error('Transfer is reserved for account transfers and cannot be used in a routine.');
      }
      let wallet = walletCache.get(item.walletId);
      if (!wallet) {
        const row = await db.getFirstAsync<{ id: string; currency: CurrencyType }>(
          'SELECT id, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
          item.walletId
        );
        if (!row) {
          throw new Error(`Account for "${merchant}" no longer exists. Please edit the routine.`);
        }
        wallet = row;
        walletCache.set(item.walletId, wallet);
      }

      const rawAmount = Number(item.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > 1e14) {
        throw new Error(`Invalid amount for "${merchant}".`);
      }
      const roundedAmount = roundForCurrency(rawAmount, wallet.currency);
      if (roundedAmount <= 0) {
        throw new Error(`Amount for "${merchant}" must be greater than zero.`);
      }

      const pocketId = item.pocketId ? String(item.pocketId).trim() : '';
      const txType: TransactionType = item.type === 'income' ? 'income' : 'expense';
      const txId = `tx_rt_${baseTs}_${i}_${Math.random().toString(36).slice(2, 6)}`;

      normalizedRows.push({
        id: txId,
        walletId: wallet.id,
        pocketId,
        merchantName: merchant.slice(0, 120),
        category: String(item.category || 'Others').trim().slice(0, 60) || 'Others',
        type: txType,
        amount: roundedAmount,
        currency: wallet.currency,
        timestamp: item.timestamp || new Date(baseTs + i * 1000).toISOString(),
        paymentMethod: String(item.paymentMethod || 'QRIS').trim().slice(0, 60) || 'QRIS',
        notes: String(item.notes || '').trim().slice(0, 500),
      });
    }

    // Validate & apply all wallet/pocket balance deltas atomically
    await applyBalanceDeltasBatch(
      db,
      normalizedRows.map((row) => ({
        walletId: row.walletId,
        pocketId: row.pocketId,
        delta: row.type === 'expense' ? -row.amount : row.amount,
      }))
    );

    // Insert all transactions inside the same atomic transaction
    const insertedIds: string[] = [];
    for (const row of normalizedRows) {
      await db.runAsync(
        `INSERT INTO transactions
         (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, is_lent, lent_to, lent_repaid_amount, lent_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, '', 0, '', 0, 'settled')`,
        row.id,
        row.walletId,
        row.pocketId,
        row.merchantName,
        row.category,
        row.type,
        row.amount,
        row.currency,
        row.timestamp,
        row.paymentMethod,
        row.notes
      );
      insertedIds.push(row.id);
    }

    // Record run date on the routine inside the same atomic transaction
    const settingRow = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_settings WHERE key = ?',
      DAILY_ROUTINES_KEY
    );
    let routines: RoutineBundle[] = [];
    if (settingRow?.value) {
      try {
        const parsed = JSON.parse(settingRow.value);
        if (Array.isArray(parsed)) routines = parsed;
      } catch {
        routines = [];
      }
    }

    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr) ? targetDateStr : '';
    const updatedRoutines = routines.map((r) => {
      if (r.id !== routineId || !validDate) return r;
      const dateSet = new Set<string>(
        Array.isArray(r.runHistoryDates)
          ? r.runHistoryDates.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
          : []
      );
      if (r.lastRunDate && /^\d{4}-\d{2}-\d{2}$/.test(r.lastRunDate)) {
        dateSet.add(r.lastRunDate);
      }
      dateSet.add(validDate);
      const sortedDates = Array.from(dateSet)
        .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
        .slice(0, 60);
      return {
        ...r,
        lastRunDate: sortedDates[0] || validDate,
        runHistoryDates: sortedDates,
      };
    });

    if (routines.length > 0 && validDate) {
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        DAILY_ROUTINES_KEY,
        JSON.stringify(updatedRoutines)
      );
    }

    return { insertedIds, updatedRoutines };
  });
}

const VALID_INVESTMENT_TYPES = new Set<InvestmentAssetType>([
  'gold',
  'mutual_fund',
  'bonds',
  'stocks',
  'deposit',
  'crypto',
  'fx',
  'other',
]);

function normalizeInvestmentType(raw: unknown): InvestmentAssetType {
  if (typeof raw === 'string' && VALID_INVESTMENT_TYPES.has(raw as InvestmentAssetType)) {
    return raw as InvestmentAssetType;
  }
  return 'other';
}

function normalizeDepositRolloverModeDb(raw?: string | null): DepositRolloverMode {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'aro') return 'aro';
  if (clean === 'aro_plus' || clean === 'aro+') return 'aro_plus';
  return 'non_aro';
}

function sanitizeDepositIsoDate(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return '';
  }
  return trimmed;
}

function sanitizeDepositRate(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(Math.min(100, n) * 10000) / 10000;
}

function sanitizeDepositTenorDays(raw: unknown, startDate?: string, maturityDate?: string): number {
  if (startDate && maturityDate) {
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const [my, mm, md] = maturityDate.split('-').map(Number);
    const diff = Math.round((Date.UTC(my, mm - 1, md) - Date.UTC(sy, sm - 1, sd)) / 86_400_000);
    if (Number.isFinite(diff) && diff > 0 && diff <= 36500) {
      return diff;
    }
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(36500, Math.round(n));
}

async function resolveDepositInterestCategory(db: SQLite.SQLiteDatabase): Promise<string> {
  const preferred = await db.getFirstAsync<{ name: string }>(
    `SELECT name FROM categories
     WHERE type = 'income' AND LOWER(TRIM(name)) IN ('interest', 'investments')
     ORDER BY CASE WHEN LOWER(TRIM(name)) = 'interest' THEN 0 ELSE 1 END
     LIMIT 1`
  );
  if (preferred?.name) return preferred.name;
  const fallback = await db.getFirstAsync<{ name: string }>(
    `SELECT name FROM categories
     WHERE type = 'income' AND LOWER(TRIM(name)) != 'transfer'
     LIMIT 1`
  );
  return fallback?.name || 'Interest';
}

function getLocalIsoDateFromTimestamp(ts?: string): string {
  if (ts && typeof ts === 'string') {
    const trimmed = ts.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const valid = sanitizeDepositIsoDate(trimmed);
      if (valid) return valid;
    }
    const parsed = new Date(trimmed);
    if (Number.isFinite(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeSnapshotSource(raw: unknown): InvestmentSnapshotSource {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'initial' || s === 'update' || s === 'buy' || s === 'sell' || s === 'fx_refresh') {
    return s;
  }
  return 'update';
}

function roundSnapshotUnitPrice(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0 || raw > 1e14) return 0;
  return Math.round(raw * 1e6) / 1e6;
}

function computeSnapshotUnitPrice(
  type: InvestmentAssetType,
  value: number,
  quantity: number,
  explicitFxRate?: number
): number {
  if (type === 'deposit') return 0;
  if (type === 'fx') {
    if (explicitFxRate && Number.isFinite(explicitFxRate) && explicitFxRate > 0) {
      return roundSnapshotUnitPrice(explicitFxRate);
    }
    if (quantity > 0 && value > 0) {
      return roundSnapshotUnitPrice(value / quantity);
    }
    return 0;
  }
  if (quantity > 0 && value > 0) {
    return roundSnapshotUnitPrice(value / quantity);
  }
  return 0;
}

async function upsertInvestmentSnapshotRow(
  db: SQLite.SQLiteDatabase,
  params: {
    assetId: string;
    snapshotDate: string;
    recordedAt: string;
    value: number;
    unitPrice: number;
    quantity: number;
    source: InvestmentSnapshotSource;
  }
): Promise<void> {
  const safeDate = sanitizeDepositIsoDate(params.snapshotDate);
  if (!params.assetId || !safeDate) return;
  const safeVal = Number.isFinite(params.value) && params.value >= 0 ? params.value : 0;
  const safeUnit = roundSnapshotUnitPrice(params.unitPrice);
  const safeQty =
    Number.isFinite(params.quantity) && params.quantity > 0
      ? Math.round(params.quantity * 1e6) / 1e6
      : 0;
  const snapId = `snap_${params.assetId}_${safeDate}`.slice(0, 140);
  await db.runAsync(
    `INSERT INTO investment_snapshots
       (id, asset_id, snapshot_date, recorded_at, value, unit_price, quantity, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(asset_id, snapshot_date) DO UPDATE SET
       recorded_at = excluded.recorded_at,
       value = excluded.value,
       unit_price = excluded.unit_price,
       quantity = excluded.quantity,
       source = excluded.source`,
    snapId,
    params.assetId,
    safeDate,
    params.recordedAt,
    safeVal,
    safeUnit,
    safeQty,
    params.source
  );
}

export async function getInvestmentSnapshots(): Promise<InvestmentSnapshot[]> {
  const db = await getDatabase();
  const [assets, existingRows] = await Promise.all([
    getInvestmentAssets(),
    db.getAllAsync<any>(
      'SELECT * FROM investment_snapshots ORDER BY asset_id ASC, snapshot_date ASC'
    ),
  ]);

  const snappedAssetIds = new Set<string>(existingRows.map((r) => String(r.asset_id || '')));
  const unseededAssets = assets.filter(
    (a) => a.type !== 'deposit' && !snappedAssetIds.has(a.id) && (a.currentValue > 0 || (a.quantity ?? 0) > 0)
  );

  if (unseededAssets.length > 0) {
    await runSerializedWrite(async () => {
      for (const a of unseededAssets) {
        const earliestTx = await db.getFirstAsync<{
          timestamp: string;
          amount: number;
          exchange_rate?: number;
        }>(
          `SELECT timestamp, amount, exchange_rate
           FROM transactions
           WHERE investment_asset_id = ?
           ORDER BY timestamp ASC
           LIMIT 1`,
          a.id
        );
        const qty = a.quantity ?? 0;
        const currDate = getLocalIsoDateFromTimestamp(a.updatedAt);
        const currIso = a.updatedAt || new Date().toISOString();
        const currUnit = computeSnapshotUnitPrice(a.type, a.currentValue, qty);

        if (earliestTx?.timestamp && a.costBasis > 0) {
          const txDate = getLocalIsoDateFromTimestamp(earliestTx.timestamp);
          if (txDate < currDate) {
            const initRate =
              a.type === 'fx' &&
              Number.isFinite(Number(earliestTx.exchange_rate)) &&
              Number(earliestTx.exchange_rate) > 0
                ? Number(earliestTx.exchange_rate)
                : undefined;
            const initUnit = computeSnapshotUnitPrice(a.type, a.costBasis, qty, initRate);
            await upsertInvestmentSnapshotRow(db, {
              assetId: a.id,
              snapshotDate: txDate,
              recordedAt: earliestTx.timestamp,
              value: a.costBasis,
              unitPrice: initUnit,
              quantity: qty,
              source: 'initial',
            });
            await upsertInvestmentSnapshotRow(db, {
              assetId: a.id,
              snapshotDate: currDate,
              recordedAt: currIso,
              value: a.currentValue,
              unitPrice: currUnit,
              quantity: qty,
              source: 'update',
            });
            continue;
          }
        }

        await upsertInvestmentSnapshotRow(db, {
          assetId: a.id,
          snapshotDate: currDate,
          recordedAt: currIso,
          value: a.currentValue,
          unitPrice: currUnit,
          quantity: qty,
          source: 'initial',
        });
      }
    });
  }

  const finalRows =
    unseededAssets.length > 0
      ? await db.getAllAsync<any>(
          'SELECT * FROM investment_snapshots ORDER BY asset_id ASC, snapshot_date ASC'
        )
      : existingRows;

  return finalRows
    .map((r) => {
      const safeDate = sanitizeDepositIsoDate(r.snapshot_date);
      if (!r.asset_id || !safeDate) return null;
      const val = Number(r.value);
      const unitP = Number(r.unit_price);
      const qty = Number(r.quantity);
      return {
        id: String(r.id || `snap_${r.asset_id}_${safeDate}`),
        assetId: String(r.asset_id),
        snapshotDate: safeDate,
        recordedAt: String(r.recorded_at || `${safeDate}T00:00:00.000Z`),
        value: Number.isFinite(val) && val >= 0 ? val : 0,
        unitPrice: Number.isFinite(unitP) && unitP >= 0 ? unitP : 0,
        quantity: Number.isFinite(qty) && qty >= 0 ? qty : 0,
        source: normalizeSnapshotSource(r.source),
      } as InvestmentSnapshot;
    })
    .filter((item): item is InvestmentSnapshot => item !== null);
}

/**
 * Quick 1-tap valuation update for non-deposit, non-FX holdings (e.g. Gold, RDPU, Stocks).
 * Always upserts today's daily snapshot so flat days and price changes both plot accurately.
 */
export async function updateInvestmentAssetValue(
  assetId: string,
  newCurrentValue: number
): Promise<void> {
  const cleanId = (assetId || '').trim();
  if (!cleanId) {
    throw new Error('Asset identifier is required.');
  }
  const rawVal = Number(newCurrentValue);
  if (!Number.isFinite(rawVal) || rawVal < 0 || rawVal > 1e14) {
    throw new Error('Current value must be a valid non-negative number.');
  }
  const db = await getDatabase();
  await withSerializedTransaction(db, async () => {
    const existing = await db.getFirstAsync<{
      id: string;
      type: string;
      currency: CurrencyType;
      quantity: number;
    }>('SELECT id, type, currency, quantity FROM investment_assets WHERE id = ?', cleanId);

    if (!existing) {
      throw new Error('Selected investment asset was not found.');
    }
    const assetType = normalizeInvestmentType(existing.type);
    if (assetType === 'deposit' || assetType === 'fx') {
      throw new Error('Quick value updates are only supported for manually valued investments.');
    }

    const curr: CurrencyType = existing.currency === 'USD' ? 'USD' : 'IDR';
    const safeVal = roundForCurrency(rawVal, curr);
    const safeQty = Number.isFinite(Number(existing.quantity))
      ? Math.max(0, Number(existing.quantity))
      : 0;
    const updatedAt = new Date().toISOString();
    const snapshotDate = getLocalIsoDateFromTimestamp(updatedAt);
    const unitPrice = computeSnapshotUnitPrice(assetType, safeVal, safeQty);

    await db.runAsync(
      'UPDATE investment_assets SET current_value = ?, updated_at = ? WHERE id = ?',
      safeVal,
      updatedAt,
      cleanId
    );

    await upsertInvestmentSnapshotRow(db, {
      assetId: cleanId,
      snapshotDate,
      recordedAt: updatedAt,
      value: safeVal,
      unitPrice,
      quantity: safeQty,
      source: 'update',
    });
  });
}

/**
 * Records today's live FX rate into `investment_snapshots` for all foreign currency holdings.
 * Only writes when today's snapshot is missing or the rate/quantity changed.
 */
export async function syncFxInvestmentSnapshots(
  fxRatesToIdr: Record<string, number>,
  snapshotDateOverride?: string
): Promise<boolean> {
  if (!fxRatesToIdr || typeof fxRatesToIdr !== 'object') return false;
  const db = await getDatabase();
  const fxAssets = await db.getAllAsync<{
    id: string;
    unit_label: string;
    currency: string;
    quantity: number;
    current_value: number;
  }>("SELECT id, unit_label, currency, quantity, current_value FROM investment_assets WHERE type = 'fx'");

  if (fxAssets.length === 0) return false;

  const nowIso = new Date().toISOString();
  const todayDate = sanitizeDepositIsoDate(snapshotDateOverride) || getLocalIsoDateFromTimestamp(nowIso);
  let didChange = false;

  await runSerializedWrite(async () => {
    for (const a of fxAssets) {
      const code = String(a.unit_label || a.currency || 'USD').trim().toUpperCase();
      const rawRate = Number(fxRatesToIdr[code]);
      if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate >= 1e8) continue;
      const qty = Number.isFinite(Number(a.quantity)) ? Math.max(0, Number(a.quantity)) : 0;
      const currVal = Number.isFinite(Number(a.current_value))
        ? Math.max(0, Number(a.current_value))
        : 0;
      if (qty <= 0 && currVal <= 0) continue;

      const unitPrice = roundSnapshotUnitPrice(rawRate);
      const valueIdr = qty > 0 ? roundForCurrency(qty * unitPrice, 'IDR') : roundForCurrency(currVal, 'IDR');

      const todayRow = await db.getFirstAsync<{
        unit_price: number;
        quantity: number;
      }>(
        'SELECT unit_price, quantity FROM investment_snapshots WHERE asset_id = ? AND snapshot_date = ?',
        a.id,
        todayDate
      );

      if (
        todayRow &&
        Math.abs(Number(todayRow.unit_price) - unitPrice) < 1e-4 &&
        Math.abs(Number(todayRow.quantity) - qty) < 1e-6
      ) {
        continue;
      }

      await upsertInvestmentSnapshotRow(db, {
        assetId: a.id,
        snapshotDate: todayDate,
        recordedAt: nowIso,
        value: valueIdr,
        unitPrice,
        quantity: qty,
        source: 'fx_refresh',
      });
      didChange = true;
    }
  });

  return didChange;
}

export async function getInvestmentAssets(): Promise<InvestmentAsset[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<any>(
    'SELECT * FROM investment_assets ORDER BY current_value DESC, name ASC'
  );
  return rows.map((r) => {
    const curr: CurrencyType = r.currency === 'USD' ? 'USD' : 'IDR';
    const startDate = sanitizeDepositIsoDate(r.start_date);
    const maturityDate = sanitizeDepositIsoDate(r.maturity_date);
    return {
      id: r.id,
      name: r.name,
      type: normalizeInvestmentType(r.type),
      platform: r.platform || '',
      currency: curr,
      quantity: Number.isFinite(Number(r.quantity)) ? Number(r.quantity) : 0,
      unitLabel: r.unit_label || '',
      costBasis: roundForCurrency(
        Number.isFinite(Number(r.cost_basis)) ? Math.max(0, Number(r.cost_basis)) : 0,
        curr
      ),
      currentValue: roundForCurrency(
        Number.isFinite(Number(r.current_value)) ? Math.max(0, Number(r.current_value)) : 0,
        curr
      ),
      linkedWalletId: r.linked_wallet_id || '',
      notes: r.notes || '',
      updatedAt: r.updated_at || new Date().toISOString(),
      interestRate: sanitizeDepositRate(r.interest_rate),
      taxRate: sanitizeDepositRate(r.tax_rate),
      startDate,
      maturityDate,
      tenorDays: sanitizeDepositTenorDays(r.tenor_days, startDate, maturityDate),
      rolloverMode: normalizeDepositRolloverModeDb(r.rollover_mode),
    };
  });
}

export interface SaveInvestmentAssetInput {
  id?: string;
  name: string;
  type: InvestmentAssetType;
  platform?: string;
  currency: CurrencyType;
  quantity?: number;
  unitLabel?: string;
  costBasis: number;
  currentValue: number;
  linkedWalletId?: string;
  notes?: string;
  interestRate?: number;
  taxRate?: number;
  startDate?: string;
  maturityDate?: string;
  tenorDays?: number;
  rolloverMode?: DepositRolloverMode;
}

export async function saveInvestmentAsset(input: SaveInvestmentAssetInput): Promise<string> {
  const name = (input.name || '').trim().slice(0, 80);
  if (!name) {
    throw new Error('Asset name is required.');
  }
  const safeType = normalizeInvestmentType(input.type);
  const currency: CurrencyType =
    safeType === 'deposit' ? 'IDR' : input.currency === 'USD' ? 'USD' : 'IDR';
  const rawCurrent = Number(input.currentValue);
  const rawCost = Number(input.costBasis ?? 0);
  const rawQty = Number(input.quantity ?? 0);
  if (!Number.isFinite(rawCurrent) || rawCurrent < 0 || rawCurrent > 1e14) {
    throw new Error('Current value must be a valid non-negative number.');
  }
  if (!Number.isFinite(rawCost) || rawCost < 0 || rawCost > 1e14) {
    throw new Error('Cost basis must be a valid non-negative number.');
  }
  if (!Number.isFinite(rawQty) || rawQty < 0 || rawQty > 1e12) {
    throw new Error('Quantity must be a valid non-negative number.');
  }

  const safePlatform = (input.platform || '').trim().slice(0, 60);
  const safeUnit = (input.unitLabel || '').trim().slice(0, 20);
  const safeNotes = (input.notes || '').trim().slice(0, 300);
  const safeLinkedWalletId = (input.linkedWalletId || '').trim().slice(0, 120);
  const safeCost = roundForCurrency(rawCost, currency);
  const safeCurrent = roundForCurrency(rawCurrent, currency);
  const safeQty = rawQty > 0 ? Math.round(rawQty * 1e6) / 1e6 : 0;
  const safeInterestRate = safeType === 'deposit' ? sanitizeDepositRate(input.interestRate) : 0;
  const safeTaxRate = safeType === 'deposit' ? sanitizeDepositRate(input.taxRate) : 0;
  const safeStartDate = safeType === 'deposit' ? sanitizeDepositIsoDate(input.startDate) : '';
  const safeMaturityDate = safeType === 'deposit' ? sanitizeDepositIsoDate(input.maturityDate) : '';
  const safeTenorDays =
    safeType === 'deposit'
      ? sanitizeDepositTenorDays(input.tenorDays, safeStartDate, safeMaturityDate)
      : 0;
  const safeRolloverMode: DepositRolloverMode =
    safeType === 'deposit' ? normalizeDepositRolloverModeDb(input.rolloverMode) : 'non_aro';

  if (safeType === 'deposit' && safeStartDate && safeMaturityDate && safeTenorDays <= 0) {
    throw new Error('Maturity date must be after the placement date.');
  }

  const updatedAt = new Date().toISOString();
  const id =
    input.id && input.id.trim()
      ? input.id.trim().slice(0, 120)
      : `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const db = await getDatabase();
  await runSerializedWrite(async () => {
    const existingRow = await db.getFirstAsync<{
      current_value: number;
      quantity: number;
      type: string;
    }>('SELECT current_value, quantity, type FROM investment_assets WHERE id = ?', id);

    await db.runAsync(
      `INSERT INTO investment_assets
         (id, name, type, platform, currency, quantity, unit_label, cost_basis, current_value, linked_wallet_id, notes, updated_at, interest_rate, tax_rate, start_date, maturity_date, tenor_days, rollover_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         type = excluded.type,
         platform = excluded.platform,
         currency = excluded.currency,
         quantity = excluded.quantity,
         unit_label = excluded.unit_label,
         cost_basis = excluded.cost_basis,
         current_value = excluded.current_value,
         linked_wallet_id = excluded.linked_wallet_id,
         notes = excluded.notes,
         updated_at = excluded.updated_at,
         interest_rate = excluded.interest_rate,
         tax_rate = excluded.tax_rate,
         start_date = excluded.start_date,
         maturity_date = excluded.maturity_date,
         tenor_days = excluded.tenor_days,
         rollover_mode = excluded.rollover_mode`,
      id,
      name,
      safeType,
      safePlatform,
      currency,
      safeQty,
      safeUnit,
      safeCost,
      safeCurrent,
      safeLinkedWalletId,
      safeNotes,
      updatedAt,
      safeInterestRate,
      safeTaxRate,
      safeStartDate,
      safeMaturityDate,
      safeTenorDays,
      safeRolloverMode
    );

    if (safeType !== 'deposit') {
      const eps = currency === 'USD' ? 0.005 : 0.5;
      const isNewAsset = !existingRow;
      const valueChanged =
        existingRow && Math.abs(Number(existingRow.current_value) - safeCurrent) > eps;
      const qtyChanged =
        existingRow && Math.abs(Number(existingRow.quantity) - safeQty) > 1e-7;
      const switchedFromDeposit =
        existingRow && normalizeInvestmentType(existingRow.type) === 'deposit';

      if (
        (isNewAsset || valueChanged || qtyChanged || switchedFromDeposit) &&
        (safeCurrent > 0 || safeQty > 0)
      ) {
        const snapDate = getLocalIsoDateFromTimestamp(updatedAt);
        const unitPrice = computeSnapshotUnitPrice(safeType, safeCurrent, safeQty);
        await upsertInvestmentSnapshotRow(db, {
          assetId: id,
          snapshotDate: snapDate,
          recordedAt: updatedAt,
          value: safeCurrent,
          unitPrice,
          quantity: safeQty,
          source: isNewAsset ? 'initial' : 'update',
        });
      }
    }
  });
  return id;
}

export interface ExecuteInvestmentTradeParams {
  assetId: string;
  action: 'buy' | 'sell';
  walletId: string;
  pocketId?: string;
  walletAmount: number;
  assetAmount?: number;
  exchangeRate?: number;
  quantity?: number;
  notes?: string;
}

export interface ExecuteInvestmentTradeResult {
  txId: string;
  walletAmount: number;
  assetAmount: number;
  newCostBasis: number;
  newCurrentValue: number;
  newQuantity: number;
  realizedPnl: number;
}

/**
 * Executes an atomic Buy or Sell between a wallet (optionally pocket) and a standalone investment asset.
 * Logged with category='Transfer' and payment_method='Investment' so it stays non-spending in Tracker
 * while clearly retaining its investment link for warning on delete.
 */
export async function executeInvestmentTrade(
  params: ExecuteInvestmentTradeParams
): Promise<ExecuteInvestmentTradeResult> {
  const walletAmtRaw = Number(params.walletAmount);
  if (!Number.isFinite(walletAmtRaw) || walletAmtRaw <= 0 || walletAmtRaw > 1e14) {
    throw new Error('Trade amount must be greater than zero.');
  }
  const qtyRaw = Number(params.quantity ?? 0);
  if (!Number.isFinite(qtyRaw) || qtyRaw < 0 || qtyRaw > 1e12) {
    throw new Error('Quantity must be a valid non-negative number.');
  }
  const db = await getDatabase();

  return withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
      currency: CurrencyType;
    }>(
      'SELECT id, name, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      params.walletId
    );
    if (!wallet) {
      throw new Error('Selected account was not found.');
    }

    const asset = await db.getFirstAsync<{
      id: string;
      name: string;
      type: string;
      unit_label: string;
      currency: CurrencyType;
      quantity: number;
      cost_basis: number;
      current_value: number;
      linked_wallet_id: string;
    }>(
      'SELECT id, name, type, unit_label, currency, quantity, cost_basis, current_value, linked_wallet_id FROM investment_assets WHERE id = ?',
      params.assetId
    );
    if (!asset) {
      throw new Error('Investment asset was not found.');
    }
    if (normalizeInvestmentType(asset.type) === 'deposit') {
      throw new Error('Time deposits must be managed using Disburse or Rollover.');
    }

    const wCurr: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
    const aCurr: CurrencyType = asset.currency === 'USD' ? 'USD' : 'IDR';
    const isFxAsset = asset.type === 'fx';
    if (isFxAsset && wCurr !== 'IDR') {
      throw new Error('Foreign currency trades must be settled using an IDR account.');
    }
    const fxCode = (asset.unit_label || 'USD').trim().toUpperCase();
    const walletAmount = roundForCurrency(walletAmtRaw, wCurr);
    if (walletAmount <= 0) {
      throw new Error('Trade amount must be greater than zero.');
    }

    let safeRate = 0;
    let assetAmount = walletAmount;
    if (wCurr !== aCurr) {
      const rateRaw = Number(params.exchangeRate);
      if (!Number.isFinite(rateRaw) || rateRaw <= 0 || rateRaw > 1e9) {
        throw new Error('Enter a valid exchange rate for cross-currency trades.');
      }
      safeRate = rateRaw;
      const explicitAssetAmt = Number(params.assetAmount);
      if (Number.isFinite(explicitAssetAmt) && explicitAssetAmt > 0) {
        assetAmount = roundForCurrency(explicitAssetAmt, aCurr);
      } else if (wCurr === 'IDR' && aCurr === 'USD') {
        assetAmount = roundForCurrency(walletAmount / safeRate, 'USD');
      } else {
        assetAmount = roundForCurrency(walletAmount * safeRate, 'IDR');
      }
      if (assetAmount <= 0) {
        throw new Error('Converted asset amount must be greater than zero.');
      }
    } else if (isFxAsset && Number.isFinite(Number(params.exchangeRate)) && Number(params.exchangeRate) > 0) {
      safeRate = Number(params.exchangeRate);
    }

    const safeQty = qtyRaw > 0 ? Math.round(qtyRaw * 1e6) / 1e6 : 0;
    const prevQty = Number.isFinite(Number(asset.quantity)) ? Math.max(0, Number(asset.quantity)) : 0;
    const prevCost = roundForCurrency(Math.max(0, Number(asset.cost_basis) || 0), aCurr);
    const prevCurrent = roundForCurrency(Math.max(0, Number(asset.current_value) || 0), aCurr);

    const pocketId = (params.pocketId || '').trim();
    if (pocketId) {
      const pocket = await db.getFirstAsync<{ id: string; balance: number; wallet_id: string }>(
        'SELECT id, balance, wallet_id FROM pockets WHERE id = ?',
        pocketId
      );
      if (!pocket || pocket.wallet_id !== wallet.id) {
        throw new Error('Selected pocket does not belong to this account.');
      }
      if (params.action === 'buy' && walletAmount > pocket.balance + (wCurr === 'USD' ? 0.005 : 0.01)) {
        throw new InsufficientFundsError('pocket', pocket.balance, 'Insufficient pocket balance.');
      }
    } else if (params.action === 'buy') {
      const allocRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) as total FROM pockets WHERE wallet_id = ?',
        wallet.id
      );
      const allocated = roundForCurrency(Number(allocRow?.total) || 0, wCurr);
      const available = roundForCurrency(Math.max(0, wallet.balance - allocated), wCurr);
      if (walletAmount > available + (wCurr === 'USD' ? 0.005 : 0.01)) {
        throw new InsufficientFundsError('account', available, 'Insufficient unallocated balance.');
      }
    }

    let newQty = prevQty;
    let newCost = prevCost;
    let newCurrent = prevCurrent;
    let realizedPnl = 0;

    if (params.action === 'buy') {
      newQty = Math.round((prevQty + safeQty) * 1e6) / 1e6;
      newCost = roundForCurrency(prevCost + assetAmount, aCurr);
      newCurrent = roundForCurrency(prevCurrent + assetAmount, aCurr);

      await applyBalanceDeltasBatch(
        db,
        [{ walletId: wallet.id, pocketId, delta: -walletAmount }],
        { disallowNegativeWalletIds: [wallet.id] }
      );
    } else {
      if (prevQty > 0 && safeQty > prevQty + 1e-6) {
        throw new Error('Quantity sold exceeds your current holding.');
      }
      if (prevQty > 0 && safeQty > 0) {
        const ratio = Math.min(1, safeQty / prevQty);
        newQty = Math.max(0, Math.round((prevQty - safeQty) * 1e6) / 1e6);
        const costSold = prevCost * ratio;
        newCost = roundForCurrency(Math.max(0, prevCost - costSold), aCurr);
        newCurrent =
          ratio >= 0.999999
            ? 0
            : isFxAsset && safeRate > 0
              ? roundForCurrency(newQty * safeRate, aCurr)
              : roundForCurrency(Math.max(0, prevCurrent - assetAmount), aCurr);
        realizedPnl = roundForCurrency(assetAmount - costSold, aCurr);
      } else {
        const costReduction = Math.min(prevCost, assetAmount);
        newCost = roundForCurrency(Math.max(0, prevCost - costReduction), aCurr);
        newCurrent = roundForCurrency(Math.max(0, prevCurrent - assetAmount), aCurr);
        realizedPnl = roundForCurrency(assetAmount - costReduction, aCurr);
      }

      await applyBalanceDeltasBatch(db, [{ walletId: wallet.id, pocketId, delta: walletAmount }]);
    }

    const updatedAt = new Date().toISOString();
    await db.runAsync(
      `UPDATE investment_assets
       SET quantity = ?, cost_basis = ?, current_value = ?, linked_wallet_id = '', updated_at = ?
       WHERE id = ?`,
      newQty,
      newCost,
      newCurrent,
      updatedAt,
      asset.id
    );

    const normalizedTradeAssetType = normalizeInvestmentType(asset.type);
    if (normalizedTradeAssetType !== 'deposit') {
      const snapDate = getLocalIsoDateFromTimestamp(updatedAt);
      const isFullSell = params.action === 'sell' && newQty <= 0 && newCurrent <= 0;
      const realizedUnitPrice =
        isFxAsset && safeRate > 0
          ? roundSnapshotUnitPrice(safeRate)
          : safeQty > 0 && assetAmount > 0
            ? roundSnapshotUnitPrice(assetAmount / safeQty)
            : 0;
      const postTradeUnitPrice = isFullSell
        ? realizedUnitPrice
        : computeSnapshotUnitPrice(
            normalizedTradeAssetType,
            newCurrent,
            newQty,
            isFxAsset && safeRate > 0 ? safeRate : undefined
          );
      // On full sell without unit price, avoid logging a synthetic 0 crash point
      if (!isFullSell || postTradeUnitPrice > 0) {
        await upsertInvestmentSnapshotRow(db, {
          assetId: asset.id,
          snapshotDate: snapDate,
          recordedAt: updatedAt,
          value: isFullSell ? assetAmount : newCurrent,
          unitPrice: postTradeUnitPrice,
          quantity: newQty,
          source: params.action,
        });
      }
    }

    const txId = `tx_inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const txType: TransactionType = params.action === 'buy' ? 'expense' : 'income';
    const merchant = `${params.action === 'buy' ? 'Buy' : 'Sell'} ${asset.name}`.slice(0, 120);
    const noteParts: string[] = [];
    if (params.notes && params.notes.trim()) {
      noteParts.push(params.notes.trim().slice(0, 260));
    }
    if (wCurr !== aCurr) {
      noteParts.push(`Converted ${params.action === 'buy' ? 'to' : 'from'} ${aCurr}`);
      noteParts.push(`Rate: 1 USD = ${safeRate.toLocaleString('en-US')} IDR`);
    } else if (isFxAsset && safeRate > 0) {
      noteParts.push(`Rate: 1 ${fxCode} = ${safeRate.toLocaleString('en-US')} IDR`);
    }
    if (safeQty > 0) {
      noteParts.push(isFxAsset ? `${safeQty} ${fxCode}` : `Qty: ${safeQty}`);
    }

    await db.runAsync(
      `INSERT INTO transactions
         (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, investment_asset_id, investment_action)
       VALUES (?, ?, ?, ?, 'Transfer', ?, ?, ?, 0, 0, ?, 'Investment', ?, '', NULL, ?, ?, ?)`,
      txId,
      wallet.id,
      pocketId,
      merchant,
      txType,
      walletAmount,
      wCurr,
      updatedAt,
      noteParts.join(' • ').slice(0, 500),
      safeRate,
      asset.id,
      params.action
    );

    return {
      txId,
      walletAmount,
      assetAmount,
      newCostBasis: newCost,
      newCurrentValue: newCurrent,
      newQuantity: newQty,
      realizedPnl,
    };
  });
}

export interface CreateAndBuyInvestmentParams {
  name: string;
  type: InvestmentAssetType;
  platform?: string;
  currency: CurrencyType;
  unitLabel?: string;
  walletId: string;
  pocketId?: string;
  walletAmount: number;
  assetAmount?: number;
  exchangeRate?: number;
  quantity?: number;
  notes?: string;
  interestRate?: number;
  taxRate?: number;
  startDate?: string;
  maturityDate?: string;
  tenorDays?: number;
  rolloverMode?: DepositRolloverMode;
}

export interface CreateAndBuyInvestmentResult {
  assetId: string;
  txId: string;
  walletAmount: number;
  assetAmount: number;
}

/**
 * Atomically creates a new investment/deposit asset AND executes its initial Buy/Placement
 * from the selected account (and optional pocket) in a single SQLite transaction.
 */
export async function createAndBuyInvestmentAsset(
  params: CreateAndBuyInvestmentParams
): Promise<CreateAndBuyInvestmentResult> {
  const safeName = (params.name || '').trim().slice(0, 80);
  if (!safeName) {
    throw new Error('Asset name is required.');
  }
  const walletAmtRaw = Number(params.walletAmount);
  if (!Number.isFinite(walletAmtRaw) || walletAmtRaw <= 0 || walletAmtRaw > 1e14) {
    throw new Error('Purchase amount must be greater than zero.');
  }
  const qtyRaw = Number(params.quantity ?? 0);
  if (!Number.isFinite(qtyRaw) || qtyRaw < 0 || qtyRaw > 1e12) {
    throw new Error('Quantity must be a valid non-negative number.');
  }
  const safeType = normalizeInvestmentType(params.type);
  const isDepositAsset = safeType === 'deposit';
  const safePlatform = (params.platform || '').trim().slice(0, 60);
  const aCurr: CurrencyType = isDepositAsset ? 'IDR' : params.currency === 'USD' ? 'USD' : 'IDR';
  const safeUnit = (params.unitLabel || '').trim().slice(0, 20);
  const safeNotes = (params.notes || '').trim().slice(0, 300);
  const safeQty = qtyRaw > 0 ? Math.round(qtyRaw * 1e6) / 1e6 : 0;

  const safeInterestRate = isDepositAsset ? sanitizeDepositRate(params.interestRate) : 0;
  const safeTaxRate = isDepositAsset ? sanitizeDepositRate(params.taxRate) : 0;
  const safeStartDate = isDepositAsset ? sanitizeDepositIsoDate(params.startDate) : '';
  const safeMaturityDate = isDepositAsset ? sanitizeDepositIsoDate(params.maturityDate) : '';
  const safeTenorDays = isDepositAsset
    ? sanitizeDepositTenorDays(params.tenorDays, safeStartDate, safeMaturityDate)
    : 0;
  const safeRolloverMode: DepositRolloverMode = isDepositAsset
    ? normalizeDepositRolloverModeDb(params.rolloverMode)
    : 'non_aro';

  if (isDepositAsset && safeStartDate && safeMaturityDate && safeTenorDays <= 0) {
    throw new Error('Maturity date must be after the placement date.');
  }

  const db = await getDatabase();

  return withSerializedTransaction(db, async () => {
    const wallet = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
      currency: CurrencyType;
    }>(
      'SELECT id, name, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      params.walletId
    );
    if (!wallet) {
      throw new Error('Selected account was not found.');
    }

    const wCurr: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
    const walletAmount = roundForCurrency(walletAmtRaw, wCurr);
    if (walletAmount <= 0) {
      throw new Error('Purchase amount must be greater than zero.');
    }

    const isFxAsset = safeType === 'fx';
    if (isFxAsset && wCurr !== 'IDR') {
      throw new Error('Foreign currency trades must be settled using an IDR account.');
    }
    if (isDepositAsset && wCurr !== 'IDR') {
      throw new Error('Time deposits must be placed using an IDR account.');
    }
    const fxCode = (safeUnit || 'USD').trim().toUpperCase();
    let safeRate = 0;
    let assetAmount = walletAmount;
    if (wCurr !== aCurr) {
      const rateRaw = Number(params.exchangeRate);
      if (!Number.isFinite(rateRaw) || rateRaw <= 0 || rateRaw > 1e9) {
        throw new Error('Enter a valid exchange rate for cross-currency purchases.');
      }
      safeRate = rateRaw;
      const explicitAssetAmt = Number(params.assetAmount);
      if (Number.isFinite(explicitAssetAmt) && explicitAssetAmt > 0) {
        assetAmount = roundForCurrency(explicitAssetAmt, aCurr);
      } else if (wCurr === 'IDR' && aCurr === 'USD') {
        assetAmount = roundForCurrency(walletAmount / safeRate, 'USD');
      } else {
        assetAmount = roundForCurrency(walletAmount * safeRate, 'IDR');
      }
      if (assetAmount <= 0) {
        throw new Error('Converted asset amount must be greater than zero.');
      }
    } else if (isFxAsset && Number.isFinite(Number(params.exchangeRate)) && Number(params.exchangeRate) > 0) {
      safeRate = Number(params.exchangeRate);
    }

    const pocketId = (params.pocketId || '').trim();
    if (pocketId) {
      const pocket = await db.getFirstAsync<{ id: string; balance: number; wallet_id: string }>(
        'SELECT id, balance, wallet_id FROM pockets WHERE id = ?',
        pocketId
      );
      if (!pocket || pocket.wallet_id !== wallet.id) {
        throw new Error('Selected pocket does not belong to this account.');
      }
      if (walletAmount > pocket.balance + (wCurr === 'USD' ? 0.005 : 0.01)) {
        throw new InsufficientFundsError('pocket', pocket.balance, 'Insufficient pocket balance.');
      }
    } else {
      const allocRow = await db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(balance), 0) as total FROM pockets WHERE wallet_id = ?',
        wallet.id
      );
      const allocated = roundForCurrency(Number(allocRow?.total) || 0, wCurr);
      const available = roundForCurrency(Math.max(0, wallet.balance - allocated), wCurr);
      if (walletAmount > available + (wCurr === 'USD' ? 0.005 : 0.01)) {
        throw new InsufficientFundsError('account', available, 'Insufficient unallocated balance.');
      }
    }

    const updatedAt = new Date().toISOString();
    const assetId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    await db.runAsync(
      `INSERT INTO investment_assets
         (id, name, type, platform, currency, quantity, unit_label, cost_basis, current_value, linked_wallet_id, notes, updated_at, interest_rate, tax_rate, start_date, maturity_date, tenor_days, rollover_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)`,
      assetId,
      safeName,
      safeType,
      safePlatform,
      aCurr,
      safeQty,
      safeUnit,
      assetAmount,
      assetAmount,
      safeNotes,
      updatedAt,
      safeInterestRate,
      safeTaxRate,
      safeStartDate,
      safeMaturityDate,
      safeTenorDays,
      safeRolloverMode
    );

    if (!isDepositAsset) {
      const snapDate = getLocalIsoDateFromTimestamp(updatedAt);
      const initUnitPrice = computeSnapshotUnitPrice(
        safeType,
        assetAmount,
        safeQty,
        isFxAsset && safeRate > 0 ? safeRate : undefined
      );
      await upsertInvestmentSnapshotRow(db, {
        assetId,
        snapshotDate: snapDate,
        recordedAt: updatedAt,
        value: assetAmount,
        unitPrice: initUnitPrice,
        quantity: safeQty,
        source: 'initial',
      });
    }

    await applyBalanceDeltasBatch(
      db,
      [{ walletId: wallet.id, pocketId, delta: -walletAmount }],
      { disallowNegativeWalletIds: [wallet.id] }
    );

    const txId = `tx_inv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const merchant = `${isDepositAsset ? 'Place' : 'Buy'} ${safeName}`.slice(0, 120);
    const noteParts: string[] = [];
    if (safeNotes) {
      noteParts.push(safeNotes.slice(0, 260));
    }
    if (isDepositAsset) {
      if (safeInterestRate > 0) noteParts.push(`${safeInterestRate}% p.a.`);
      if (safeMaturityDate) noteParts.push(`Matures ${safeMaturityDate}`);
    } else if (wCurr !== aCurr) {
      noteParts.push(`Converted to ${aCurr}`);
      noteParts.push(`Rate: 1 USD = ${safeRate.toLocaleString('en-US')} IDR`);
    } else if (isFxAsset && safeRate > 0) {
      noteParts.push(`Rate: 1 ${fxCode} = ${safeRate.toLocaleString('en-US')} IDR`);
    }
    if (!isDepositAsset && safeQty > 0) {
      noteParts.push(isFxAsset ? `${safeQty} ${fxCode}` : `Qty: ${safeQty}`);
    }

    await db.runAsync(
      `INSERT INTO transactions
         (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, investment_asset_id, investment_action)
       VALUES (?, ?, ?, ?, 'Transfer', 'expense', ?, ?, 0, 0, ?, ?, ?, '', NULL, ?, ?, 'buy')`,
      txId,
      wallet.id,
      pocketId,
      merchant,
      walletAmount,
      wCurr,
      updatedAt,
      isDepositAsset ? 'Time Deposit' : 'Investment',
      noteParts.join(' • ').slice(0, 500),
      safeRate,
      assetId
    );

    return {
      assetId,
      txId,
      walletAmount,
      assetAmount,
    };
  });
}

export interface DisburseDepositParams {
  assetId: string;
  walletId: string;
  pocketId?: string;
  principalReturned?: number;
  netInterest: number;
  earlyBreak?: boolean;
  notes?: string;
}

export interface DisburseDepositResult {
  principalTxId: string | null;
  interestTxId: string | null;
  principalReturned: number;
  netInterest: number;
  totalDisbursed: number;
}

/**
 * Atomically disburses a Time Deposit into the chosen IDR account/pocket:
 * - Principal returns as a neutral non-income Transfer ('Investment' channel)
 * - Net interest logs as real Income under 'Interest' (counts toward Tracker cashflow)
 * - Removes the completed deposit contract from active Deposits.
 */
export async function disburseDepositAsset(
  params: DisburseDepositParams
): Promise<DisburseDepositResult> {
  const cleanAssetId = (params.assetId || '').trim();
  if (!cleanAssetId) throw new Error('Deposit asset was not found.');

  const db = await getDatabase();
  return withSerializedTransaction(db, async () => {
    const asset = await db.getFirstAsync<{
      id: string;
      name: string;
      type: string;
      currency: CurrencyType;
      current_value: number;
      interest_rate?: number;
      tax_rate?: number;
    }>(
      'SELECT id, name, type, currency, current_value, interest_rate, tax_rate FROM investment_assets WHERE id = ?',
      cleanAssetId
    );
    if (!asset || normalizeInvestmentType(asset.type) !== 'deposit') {
      throw new Error('Selected time deposit was not found.');
    }

    const wallet = await db.getFirstAsync<{
      id: string;
      name: string;
      balance: number;
      currency: CurrencyType;
    }>(
      'SELECT id, name, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
      params.walletId
    );
    if (!wallet) {
      throw new Error('Destination account was not found.');
    }
    const wCurr: CurrencyType = wallet.currency === 'USD' ? 'USD' : 'IDR';
    if (wCurr !== 'IDR') {
      throw new Error('Time deposits must be disbursed into an IDR account.');
    }

    const pocketId = (params.pocketId || '').trim();
    if (pocketId) {
      const pocket = await db.getFirstAsync<{ id: string; wallet_id: string }>(
        'SELECT id, wallet_id FROM pockets WHERE id = ?',
        pocketId
      );
      if (!pocket || pocket.wallet_id !== wallet.id) {
        throw new Error('Selected pocket does not belong to this account.');
      }
    }

    const rawPrincipal =
      params.principalReturned !== undefined ? Number(params.principalReturned) : Number(asset.current_value);
    const rawInterest = Number(params.netInterest ?? 0);
    if (!Number.isFinite(rawPrincipal) || rawPrincipal < 0 || rawPrincipal > 1e14) {
      throw new Error('Principal amount must be a valid non-negative number.');
    }
    if (!Number.isFinite(rawInterest) || rawInterest < 0 || rawInterest > 1e14) {
      throw new Error('Net interest must be a valid non-negative number.');
    }

    const safePrincipal = roundForCurrency(rawPrincipal, 'IDR');
    const safeInterest = roundForCurrency(rawInterest, 'IDR');
    const totalDisbursed = roundForCurrency(safePrincipal + safeInterest, 'IDR');
    if (totalDisbursed <= 0) {
      throw new Error('Disbursement total must be greater than zero.');
    }

    await applyBalanceDeltasBatch(db, [
      { walletId: wallet.id, pocketId, delta: totalDisbursed },
    ]);

    const nowMs = Date.now();
    const principalTs = new Date(nowMs).toISOString();
    const interestTs = new Date(nowMs + 1000).toISOString();
    const cleanNote = (params.notes || '').trim().slice(0, 260);
    let principalTxId: string | null = null;
    let interestTxId: string | null = null;

    if (safePrincipal > 0) {
      principalTxId = `tx_dep_p_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      const merchant = `${params.earlyBreak ? 'Early Break' : 'Disburse'} ${asset.name}`.slice(0, 120);
      const pNotes = [
        cleanNote,
        params.earlyBreak ? 'Early redemption principal' : 'Deposit principal returned',
      ]
        .filter(Boolean)
        .join(' • ')
        .slice(0, 500);
      await db.runAsync(
        `INSERT INTO transactions
           (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, investment_asset_id, investment_action)
         VALUES (?, ?, ?, ?, 'Transfer', 'income', ?, 'IDR', 0, 0, ?, 'Time Deposit', ?, '', NULL, 0, ?, 'sell')`,
        principalTxId,
        wallet.id,
        pocketId,
        merchant,
        safePrincipal,
        principalTs,
        pNotes,
        asset.id
      );
    }

    if (safeInterest > 0) {
      const interestCategory = await resolveDepositInterestCategory(db);
      interestTxId = `tx_dep_i_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      const merchant = `Interest · ${asset.name}`.slice(0, 120);
      const taxRate = sanitizeDepositRate(asset.tax_rate);
      const iNotes = [
        cleanNote,
        taxRate > 0 ? `Net after ${taxRate}% tax` : 'Deposit interest payout',
      ]
        .filter(Boolean)
        .join(' • ')
        .slice(0, 500);
      await db.runAsync(
        `INSERT INTO transactions
           (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, investment_asset_id, investment_action)
         VALUES (?, ?, ?, ?, ?, 'income', ?, 'IDR', 0, 0, ?, 'Bank Transfer', ?, '', NULL, 0, ?, 'sell')`,
        interestTxId,
        wallet.id,
        pocketId,
        merchant,
        interestCategory,
        safeInterest,
        interestTs,
        iNotes,
        asset.id
      );
    }

    await db.runAsync('DELETE FROM investment_assets WHERE id = ?', asset.id);

    return {
      principalTxId,
      interestTxId,
      principalReturned: safePrincipal,
      netInterest: safeInterest,
      totalDisbursed,
    };
  });
}

export interface RolloverDepositParams {
  assetId: string;
  mode: 'aro' | 'aro_plus';
  nextStartDate: string;
  nextMaturityDate: string;
  nextInterestRate?: number;
  nextTaxRate?: number;
  netInterest: number;
  walletId?: string;
  pocketId?: string;
  notes?: string;
}

export interface RolloverDepositResult {
  interestTxId: string | null;
  newPrincipal: number;
  netInterest: number;
  nextStartDate: string;
  nextMaturityDate: string;
}

/**
 * Atomically rolls over a Time Deposit into a new cycle:
 * - ARO: principal stays constant; net interest is disbursed as real Income ('Interest') to account/pocket
 * - ARO+: net interest compounds into the new deposit principal (no wallet movement)
 */
export async function rolloverDepositAsset(
  params: RolloverDepositParams
): Promise<RolloverDepositResult> {
  const cleanAssetId = (params.assetId || '').trim();
  if (!cleanAssetId) throw new Error('Deposit asset was not found.');

  const safeStart = sanitizeDepositIsoDate(params.nextStartDate);
  const safeMaturity = sanitizeDepositIsoDate(params.nextMaturityDate);
  const nextTenorDays = sanitizeDepositTenorDays(0, safeStart, safeMaturity);
  if (!safeStart || !safeMaturity || nextTenorDays <= 0) {
    throw new Error('New maturity date must be after the new start date.');
  }

  const rawInterest = Number(params.netInterest ?? 0);
  if (!Number.isFinite(rawInterest) || rawInterest < 0 || rawInterest > 1e14) {
    throw new Error('Net interest must be a valid non-negative number.');
  }
  const safeInterest = roundForCurrency(rawInterest, 'IDR');

  const db = await getDatabase();
  return withSerializedTransaction(db, async () => {
    const asset = await db.getFirstAsync<{
      id: string;
      name: string;
      type: string;
      current_value: number;
      interest_rate?: number;
      tax_rate?: number;
    }>(
      'SELECT id, name, type, current_value, interest_rate, tax_rate FROM investment_assets WHERE id = ?',
      cleanAssetId
    );
    if (!asset || normalizeInvestmentType(asset.type) !== 'deposit') {
      throw new Error('Selected time deposit was not found.');
    }

    const nextRate =
      params.nextInterestRate !== undefined
        ? sanitizeDepositRate(params.nextInterestRate)
        : sanitizeDepositRate(asset.interest_rate);
    const nextTax =
      params.nextTaxRate !== undefined
        ? sanitizeDepositRate(params.nextTaxRate)
        : sanitizeDepositRate(asset.tax_rate);

    const updatedAt = new Date().toISOString();
    const cleanNote = (params.notes || '').trim().slice(0, 260);
    let interestTxId: string | null = null;
    let newPrincipal = roundForCurrency(asset.current_value, 'IDR');

    if (params.mode === 'aro_plus') {
      newPrincipal = roundForCurrency(asset.current_value + safeInterest, 'IDR');
    } else if (safeInterest > 0) {
      if (!params.walletId) {
        throw new Error('Select an IDR account to receive the interest payout.');
      }
      const wallet = await db.getFirstAsync<{
        id: string;
        name: string;
        balance: number;
        currency: CurrencyType;
      }>(
        'SELECT id, name, balance, currency FROM wallets WHERE id = ? AND COALESCE(is_deleted, 0) = 0',
        params.walletId
      );
      if (!wallet) {
        throw new Error('Destination account was not found.');
      }
      if ((wallet.currency === 'USD' ? 'USD' : 'IDR') !== 'IDR') {
        throw new Error('Interest payouts must be deposited into an IDR account.');
      }
      const pocketId = (params.pocketId || '').trim();
      if (pocketId) {
        const pocket = await db.getFirstAsync<{ id: string; wallet_id: string }>(
          'SELECT id, wallet_id FROM pockets WHERE id = ?',
          pocketId
        );
        if (!pocket || pocket.wallet_id !== wallet.id) {
          throw new Error('Selected pocket does not belong to this account.');
        }
      }

      await applyBalanceDeltasBatch(db, [
        { walletId: wallet.id, pocketId, delta: safeInterest },
      ]);

      const interestCategory = await resolveDepositInterestCategory(db);
      interestTxId = `tx_dep_aro_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const merchant = `Interest · ${asset.name}`.slice(0, 120);
      const iNotes = [cleanNote, `ARO rollover · Matures ${safeMaturity}`]
        .filter(Boolean)
        .join(' • ')
        .slice(0, 500);
      await db.runAsync(
        `INSERT INTO transactions
           (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, investment_asset_id, investment_action)
         VALUES (?, ?, ?, ?, ?, 'income', ?, 'IDR', 0, 0, ?, 'Bank Transfer', ?, '', NULL, 0, ?, 'sell')`,
        interestTxId,
        wallet.id,
        pocketId,
        merchant,
        interestCategory,
        safeInterest,
        updatedAt,
        iNotes,
        asset.id
      );
    }

    await db.runAsync(
      `UPDATE investment_assets
       SET cost_basis = ?,
           current_value = ?,
           interest_rate = ?,
           tax_rate = ?,
           start_date = ?,
           maturity_date = ?,
           tenor_days = ?,
           rollover_mode = ?,
           updated_at = ?
       WHERE id = ?`,
      newPrincipal,
      newPrincipal,
      nextRate,
      nextTax,
      safeStart,
      safeMaturity,
      nextTenorDays,
      params.mode,
      updatedAt,
      asset.id
    );

    return {
      interestTxId,
      newPrincipal,
      netInterest: safeInterest,
      nextStartDate: safeStart,
      nextMaturityDate: safeMaturity,
    };
  });
}

export interface DeleteInvestmentAssetOptions {
  revertTrades?: boolean;
}

export async function deleteInvestmentAsset(
  id: string,
  options?: DeleteInvestmentAssetOptions
): Promise<void> {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  const db = await getDatabase();
  const revertTrades = Boolean(options?.revertTrades);
  const imagesToDelete: string[] = [];

  await withSerializedTransaction(db, async () => {
    if (revertTrades) {
      const linkedRows = await db.getAllAsync<{
        id: string;
        wallet_id: string;
        pocket_id: string;
        type: TransactionType;
        amount: number;
        image_uri?: string;
        deleted_wallet_name?: string;
        deleted_pocket_name?: string;
      }>(
        `SELECT id, wallet_id, pocket_id, type, amount, image_uri, deleted_wallet_name, deleted_pocket_name
         FROM transactions
         WHERE investment_asset_id = ?`,
        cleanId
      );

      if (linkedRows.length > 0) {
        const hasArchived = linkedRows.some(
          (row) => Boolean(row.deleted_wallet_name || row.deleted_pocket_name)
        );
        if (hasArchived) {
          throw new Error(
            'Cannot revert trades because one or more linked entries belong to a deleted account or pocket. Choose "Delete Asset Only" instead.'
          );
        }

        // Reverse all linked buy/placement (+amount) and sell/interest (-amount) legs atomically,
        // preventing any affected wallet's Main Balance from dropping below zero.
        const reversalLegs = linkedRows.map((row) => ({
          walletId: row.wallet_id,
          pocketId: row.pocket_id || '',
          delta: row.type === 'expense' ? row.amount : -row.amount,
        }));
        const netByWallet = new Map<string, number>();
        for (const leg of reversalLegs) {
          netByWallet.set(leg.walletId, (netByWallet.get(leg.walletId) || 0) + leg.delta);
        }
        const disallowNegativeWalletIds = Array.from(netByWallet.entries())
          .filter(([, net]) => net < -1e-9)
          .map(([walletId]) => walletId);

        await applyBalanceDeltasBatch(
          db,
          reversalLegs,
          disallowNegativeWalletIds.length > 0 ? { disallowNegativeWalletIds } : undefined
        );

        for (const row of linkedRows) {
          await db.runAsync('DELETE FROM transaction_items WHERE transaction_id = ?', row.id);
          await db.runAsync('DELETE FROM transactions WHERE id = ?', row.id);
          if (row.image_uri) {
            imagesToDelete.push(row.image_uri);
          }
        }
      }
    }

    await db.runAsync('DELETE FROM investment_snapshots WHERE asset_id = ?', cleanId);
    await db.runAsync('DELETE FROM investment_assets WHERE id = ?', cleanId);
  });

  for (const uri of imagesToDelete) {
    await deleteReceiptImageIfLocal(uri);
  }
}

export interface AppExportData {
  version: number;
  exportedAt: string;
  settings: Record<string, string>;
  wallets: Wallet[];
  pockets: Pocket[];
  categories: Category[];
  transactions: Transaction[];
  transactionItems: TransactionItem[];
  investmentAssets?: InvestmentAsset[];
  investmentSnapshots?: InvestmentSnapshot[];
}

// Export unified database snapshot into clean portable JSON
export async function exportAllData(): Promise<string> {
  const db = await getDatabase();
  const wallets = await getWallets();
  const pockets = await getPockets();
  const categories = await getCategories();
  const transactions = await getTransactions();
  const investmentAssets = await getInvestmentAssets();
  const investmentSnapshots = await getInvestmentSnapshots();
  const settingRows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM app_settings'
  );
  const itemsRows = await db.getAllAsync<any>('SELECT * FROM transaction_items');

  const settings: Record<string, string> = {};
  for (const s of settingRows) {
    if (isExcludedBackupSetting(s.key)) continue;
    settings[s.key] = s.value;
  }

  const exportPayload: AppExportData = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    wallets,
    pockets,
    categories,
    transactions,
    transactionItems: itemsRows.map((it) => ({
      id: it.id,
      transactionId: it.transaction_id,
      name: it.name,
      quantity: it.quantity,
      unitPrice: it.unit_price,
      totalPrice: it.total_price,
      category: it.category || '',
    })),
    investmentAssets,
    investmentSnapshots,
  };

  return JSON.stringify(exportPayload, null, 2);
}

// Export ledger transactions formatted as CSV for Excel / Google Sheets
export async function exportTransactionsCSV(): Promise<string> {
  const [transactions, wallets, pockets] = await Promise.all([
    getTransactions(),
    getWallets(),
    getPockets(),
  ]);

  const walletMap = new Map<string, string>();
  wallets.forEach((w) => walletMap.set(w.id, w.name));

  const pocketMap = new Map<string, string>();
  pockets.forEach((p) => pocketMap.set(p.id, p.name));

  const headers = [
    'Transaction ID',
    'Date & Time',
    'Type',
    'Account / Wallet',
    'Sub-Account / Pocket',
    'Merchant / Description',
    'Category',
    'Currency',
    'Amount',
    'Payment Method',
    'Notes',
  ];

  // Escape quotes and neutralize spreadsheet formula injection (=, +, -, @, tab, CR, LF)
  const escapeCSV = (str: any) => {
    if (str === null || str === undefined) return '""';
    let raw = String(str);
    if (/^[ \t\r\n]*[=+\-@]/.test(raw) || /^[\t\r\n]/.test(raw)) {
      raw = `'${raw}`;
    }
    const s = raw.replace(/"/g, '""');
    return `"${s}"`;
  };

  const rows = transactions.map((tx) => [
    escapeCSV(tx.id),
    escapeCSV(tx.timestamp),
    escapeCSV(tx.type),
    escapeCSV(
      tx.deletedWalletName
        ? `${tx.deletedWalletName} (Deleted Acc)`
        : (walletMap.get(tx.walletId) || 'Main Account')
    ),
    escapeCSV(
      tx.deletedPocketName
        ? `${tx.deletedPocketName} (Deleted Pocket)`
        : (tx.pocketId ? (pocketMap.get(tx.pocketId) || '') : '')
    ),
    escapeCSV(tx.merchantName),
    escapeCSV(tx.category),
    escapeCSV(tx.currency),
    tx.amount,
    escapeCSV(tx.paymentMethod),
    escapeCSV(tx.notes || ''),
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export interface ImportOptions {
  skipSnapshot?: boolean;
}

const ALLOWED_BACKUP_EXACT_SETTINGS = new Set([
  'defaults_seeded_v1',
  'categories_v2_migrated',
  'category_icons_v1_migrated',
  'transport_icon_neutral_v1',
  'privacy_mode',
  'usd_idr_rate',
  'budget_cycle_day',
  'budget_cycle_weekend_adjust',
  'daily_routines_v1',
  'accounts_view_mode',
]);

function isAllowedBackupSetting(key: string): boolean {
  if (!isSafeObjectKey(key) || isExcludedBackupSetting(key)) return false;
  if (ALLOWED_BACKUP_EXACT_SETTINGS.has(key)) return true;
  if (/^allocation_plans_(IDR|USD)$/.test(key)) return true;
  if (/^monthly_budget_(\d{4}-\d{2}_)?(IDR|USD)$/.test(key)) return true;
  if (/^category_budgets_\d{4}-\d{2}_(IDR|USD)$/.test(key)) return true;
  return false;
}

/**
 * Validates and re-serializes allowlisted backup settings before persisting into SQLite,
 * rejecting malformed JSON, prototype keys, out-of-range numbers, and oversized payloads.
 */
export function validateImportedSettingValue(key: string, rawVal: unknown): string | null {
  if (!isAllowedBackupSetting(key)) return null;
  const strVal = String(rawVal ?? '');
  if (strVal.length > 200000) return null;

  if (key === 'usd_idr_rate') {
    const parsedRate = Number(strVal);
    return Number.isFinite(parsedRate) && parsedRate > 5000 && parsedRate < 100000
      ? String(parsedRate)
      : null;
  }
  if (
    key === 'privacy_mode' ||
    key === 'budget_cycle_weekend_adjust' ||
    key === 'defaults_seeded_v1' ||
    key === 'categories_v2_migrated' ||
    key === 'category_icons_v1_migrated' ||
    key === 'transport_icon_neutral_v1'
  ) {
    return strVal === '0' || strVal === '1' ? strVal : null;
  }
  if (key === 'accounts_view_mode') {
    return strVal === 'stack' || strVal === 'list' ? strVal : null;
  }
  if (key === 'budget_cycle_day') {
    const day = Number(strVal);
    return Number.isInteger(day) && day >= 1 && day <= 31 ? String(day) : null;
  }
  if (key === 'daily_routines_v1') {
    try {
      const parsed = JSON.parse(strVal);
      if (!Array.isArray(parsed)) return null;
      return JSON.stringify(sanitizeDailyRoutines(parsed));
    } catch {
      return null;
    }
  }
  const allocMatch = /^allocation_plans_(IDR|USD)$/.exec(key);
  if (allocMatch) {
    try {
      const parsed = JSON.parse(strVal);
      if (!Array.isArray(parsed)) return null;
      const curr = allocMatch[1] as CurrencyType;
      return JSON.stringify(sanitizeAllocationPlans(parsed, curr));
    } catch {
      return null;
    }
  }
  const monthlyMatch = /^monthly_budget_(?:\d{4}-\d{2}_)?(IDR|USD)$/.exec(key);
  if (monthlyMatch) {
    const curr = monthlyMatch[1] as CurrencyType;
    const rawNum = Number(strVal);
    if (!Number.isFinite(rawNum) || rawNum < 0 || rawNum > MAX_SAFE_SETTING_AMOUNT) {
      return null;
    }
    return String(rawNum === 0 ? 0 : sanitizeBudgetNumber(rawNum, curr));
  }
  const catBudgetMatch = /^category_budgets_\d{4}-\d{2}_(IDR|USD)$/.exec(key);
  if (catBudgetMatch) {
    try {
      const parsed = JSON.parse(strVal);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const curr = catBudgetMatch[1] as CurrencyType;
      return JSON.stringify(sanitizeCategoryBudgetsMap(parsed, curr));
    } catch {
      return null;
    }
  }
  return null;
}

// Import & restore unified database snapshot inside an atomic transaction.
// The current data is snapshotted first so the restore can be undone.
export async function importAllData(
  jsonString: string,
  options: ImportOptions = {}
): Promise<void> {
  let data: any;
  try {
    data = JSON.parse(jsonString);
  } catch {
    throw new Error('Invalid JSON format. Please choose a valid REKA backup file.');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid backup structure. A REKA backup object is expected.');
  }

  if (data.version !== undefined && Number(data.version) > 1) {
    throw new Error(
      `This backup was created by a newer version of the app (v${data.version}) and cannot be restored here.`
    );
  }

  if (!Array.isArray(data.wallets) || data.wallets.length === 0) {
    throw new Error('Backup data contains no accounts. At least one account is required.');
  }

const MAX_IMPORT_WALLETS = 500;
const MAX_IMPORT_POCKETS = 2000;
const MAX_IMPORT_CATEGORIES = 500;
const MAX_IMPORT_TRANSACTIONS = 50000;
const MAX_IMPORT_ITEMS = 100000;
const MAX_IMPORT_AMOUNT = 1e14;

function clampImportStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.slice(0, maxLen);
}

function sanitizeImportCurrency(val: unknown): CurrencyType {
  return val === 'USD' ? 'USD' : 'IDR';
}

function sanitizeImportFiniteBalance(val: unknown, currency: CurrencyType): number {
  const n = Number(val);
  if (!Number.isFinite(n) || Math.abs(n) > MAX_IMPORT_AMOUNT) {
    throw new Error('The backup contains an invalid or out-of-range numeric value.');
  }
  return roundForCurrency(n, currency);
}

function sanitizeImportNonNegative(val: unknown, currency: CurrencyType): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0 || n > MAX_IMPORT_AMOUNT) {
    throw new Error('The backup contains a negative or out-of-range amount.');
  }
  return roundForCurrency(n, currency);
}

  // --- Strict structural validation before anything is deleted ---
  if (data.wallets.length > MAX_IMPORT_WALLETS) {
    throw new Error('The backup exceeds the maximum supported number of accounts.');
  }
  const walletIds = new Set<string>();
  const validatedWalletCurrency = new Map<string, CurrencyType>();
  const validatedWalletBalance = new Map<string, number>();
  for (const w of data.wallets) {
    const cleanWalletId = typeof w?.id === 'string' ? clampImportStr(w.id, 120) : '';
    if (!w || !cleanWalletId || typeof w.name !== 'string' || !w.name.trim()) {
      throw new Error('The backup contains an invalid account record.');
    }
    if (walletIds.has(cleanWalletId)) {
      throw new Error('The backup contains duplicate account ids.');
    }
    const wCurr = sanitizeImportCurrency(w.currency);
    const wBal = sanitizeImportFiniteBalance(w.balance ?? 0, wCurr);
    walletIds.add(cleanWalletId);
    validatedWalletCurrency.set(cleanWalletId, wCurr);
    validatedWalletBalance.set(cleanWalletId, wBal);
  }

  const pockets = Array.isArray(data.pockets) ? data.pockets : [];
  if (pockets.length > MAX_IMPORT_POCKETS) {
    throw new Error('The backup exceeds the maximum supported number of pockets.');
  }
  const pocketIds = new Set<string>();
  const pocketWalletMap = new Map<string, string>();
  const walletPocketSumMap = new Map<string, number>();
  for (const p of pockets) {
    const cleanPocketId = typeof p?.id === 'string' ? clampImportStr(p.id, 120) : '';
    const cleanPocketWalletId = typeof p?.walletId === 'string' ? clampImportStr(p.walletId, 120) : '';
    if (
      !p ||
      !cleanPocketId ||
      !cleanPocketWalletId ||
      !walletIds.has(cleanPocketWalletId) ||
      typeof p.name !== 'string' ||
      !p.name.trim()
    ) {
      throw new Error('The backup contains a pocket linked to a missing or invalid account.');
    }
    if (pocketIds.has(cleanPocketId)) {
      throw new Error('The backup contains duplicate pocket ids.');
    }
    const pCurr = validatedWalletCurrency.get(cleanPocketWalletId) || 'IDR';
    const safePocketBal = sanitizeImportNonNegative(p.balance ?? 0, pCurr);
    sanitizeImportNonNegative(p.targetAmount ?? 0, pCurr);
    pocketIds.add(cleanPocketId);
    pocketWalletMap.set(cleanPocketId, cleanPocketWalletId);
    walletPocketSumMap.set(
      cleanPocketWalletId,
      roundForCurrency((walletPocketSumMap.get(cleanPocketWalletId) || 0) + safePocketBal, pCurr)
    );
  }

  for (const [wId, pocketSum] of walletPocketSumMap.entries()) {
    const wCurr = validatedWalletCurrency.get(wId) || 'IDR';
    const wBal = validatedWalletBalance.get(wId) ?? 0;
    const eps = wCurr === 'USD' ? 0.005 : 0.01;
    if (pocketSum > 0 && wBal + eps < pocketSum) {
      throw new Error('The backup contains pockets whose total exceeds their account balance.');
    }
  }

  const categoriesList = Array.isArray(data.categories) ? data.categories : [];
  if (categoriesList.length > MAX_IMPORT_CATEGORIES) {
    throw new Error('The backup exceeds the maximum supported number of categories.');
  }
  for (const c of categoriesList) {
    const cleanCatId = typeof c?.id === 'string' ? clampImportStr(c.id, 120) : '';
    if (
      !c ||
      !cleanCatId ||
      typeof c.name !== 'string' ||
      !c.name.trim() ||
      (c.type !== 'expense' && c.type !== 'income')
    ) {
      throw new Error('The backup contains an invalid category record.');
    }
  }

  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  if (transactions.length > MAX_IMPORT_TRANSACTIONS) {
    throw new Error('The backup exceeds the maximum supported number of transactions.');
  }
  const txIds = new Set<string>();
  const deletedWalletStubs = new Map<string, { id: string; name: string; currency: CurrencyType }>();
  for (const tx of transactions) {
    const cleanTxId = typeof tx?.id === 'string' ? clampImportStr(tx.id, 120) : '';
    const cleanTxWalletId = typeof tx?.walletId === 'string' ? clampImportStr(tx.walletId, 120) : '';
    const delWalletName = clampImportStr(tx?.deletedWalletName || tx?.deleted_wallet_name || '', 80).trim();
    if (
      !tx ||
      !cleanTxId ||
      !cleanTxWalletId ||
      (!walletIds.has(cleanTxWalletId) && !delWalletName)
    ) {
      throw new Error('The backup contains a transaction linked to a missing account.');
    }
    const walletCurr = walletIds.has(cleanTxWalletId)
      ? validatedWalletCurrency.get(cleanTxWalletId)
      : undefined;
    const txCurr = walletCurr || sanitizeImportCurrency(tx.currency);
    if (
      walletCurr &&
      tx.currency !== undefined &&
      tx.currency !== null &&
      tx.currency !== '' &&
      sanitizeImportCurrency(tx.currency) !== walletCurr
    ) {
      throw new Error('The backup contains a transaction whose currency does not match its account.');
    }
    const safeTxAmount = sanitizeImportNonNegative(tx.amount ?? 0, txCurr);
    if (safeTxAmount <= 0) {
      throw new Error('The backup contains a transaction with a zero or invalid amount.');
    }
    sanitizeImportNonNegative(tx.taxAmount ?? 0, txCurr);
    sanitizeImportNonNegative(tx.discountAmount ?? 0, txCurr);
    sanitizeImportNonNegative(tx.lentRepaidAmount ?? tx.lent_repaid_amount ?? 0, txCurr);
    if (!walletIds.has(cleanTxWalletId) && delWalletName && !deletedWalletStubs.has(cleanTxWalletId)) {
      deletedWalletStubs.set(cleanTxWalletId, {
        id: cleanTxWalletId,
        name: delWalletName,
        currency: txCurr,
      });
    }
    if (txIds.has(cleanTxId)) {
      throw new Error('The backup contains duplicate transaction ids.');
    }
    txIds.add(cleanTxId);
  }

  const items = Array.isArray(data.transactionItems) ? data.transactionItems : [];
  if (items.length > MAX_IMPORT_ITEMS) {
    throw new Error('The backup exceeds the maximum supported number of line items.');
  }
  for (const it of items) {
    const cleanItemId = typeof it?.id === 'string' ? clampImportStr(it.id, 120) : '';
    const cleanItemTxId = typeof it?.transactionId === 'string' ? clampImportStr(it.transactionId, 120) : '';
    if (
      !it ||
      !cleanItemId ||
      !cleanItemTxId ||
      !txIds.has(cleanItemTxId)
    ) {
      throw new Error('The backup contains a line item linked to a missing transaction.');
    }
    sanitizeImportNonNegative(it.quantity ?? 1, 'USD');
    sanitizeImportNonNegative(it.unitPrice ?? 0, 'USD');
    sanitizeImportNonNegative(it.totalPrice ?? 0, 'USD');
  }

  const MAX_IMPORT_INVESTMENTS = 500;
  const investmentAssets = Array.isArray(data.investmentAssets) ? data.investmentAssets : [];
  if (investmentAssets.length > MAX_IMPORT_INVESTMENTS) {
    throw new Error('The backup exceeds the maximum supported number of investment assets.');
  }
  const investmentIds = new Set<string>();
  for (const inv of investmentAssets) {
    const cleanInvId = typeof inv?.id === 'string' ? clampImportStr(inv.id, 120) : '';
    if (!inv || !cleanInvId || typeof inv.name !== 'string' || !inv.name.trim()) {
      throw new Error('The backup contains an invalid investment asset record.');
    }
    if (investmentIds.has(cleanInvId)) {
      throw new Error('The backup contains duplicate investment asset ids.');
    }
    const invCurr = sanitizeImportCurrency(inv.currency);
    sanitizeImportNonNegative(inv.costBasis ?? 0, invCurr);
    sanitizeImportNonNegative(inv.currentValue ?? 0, invCurr);
    sanitizeImportNonNegative(inv.quantity ?? 0, 'USD');
    investmentIds.add(cleanInvId);
  }

  // Keep the pre-restore data so the user can undo an accidental restore
  let previousSnapshot = '';
  let previousReason: 'restore' | 'wipe' = 'restore';
  try {
    previousSnapshot = options.skipSnapshot
      ? await getSetting(PRE_RESTORE_KEY, '')
      : await exportAllData();
    if (options.skipSnapshot) {
      const storedReason = await getSetting(PRE_RESTORE_REASON_KEY, 'restore');
      previousReason = storedReason === 'wipe' ? 'wipe' : 'restore';
    }
  } catch {
    previousSnapshot = '';
  }

  const db = await getDatabase();
  try {
    await withSerializedTransaction(db, async () => {
      // Clear current database contents cleanly while preserving device-local security/auto-backup/disclosure keys
      await db.runAsync('DELETE FROM transaction_items');
      await db.runAsync('DELETE FROM transactions');
      await db.runAsync('DELETE FROM pockets');
      await db.runAsync('DELETE FROM wallets');
      await db.runAsync('DELETE FROM investment_snapshots');
      await db.runAsync('DELETE FROM investment_assets');
      await db.runAsync(
        "DELETE FROM app_settings WHERE key NOT LIKE 'app_lock_%' AND key NOT LIKE 'auto_backup_%' AND key != 'ai_disclosure_accepted'"
      );

      // Restore strictly allowlisted and structure-validated settings only
      if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
        for (const [k, v] of Object.entries(data.settings)) {
          const cleanSettingVal = validateImportedSettingValue(k, v);
          if (cleanSettingVal === null) continue;
          await db.runAsync(
            'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
            k,
            cleanSettingVal
          );
        }
      }

      // Restore wallets (keep the user's custom ordering)
      const walletCurrencyMap = new Map<string, CurrencyType>();
      for (const w of data.wallets) {
        const cleanWalletId = clampImportStr(w.id, 120);
        const curr = sanitizeImportCurrency(w.currency);
        walletCurrencyMap.set(cleanWalletId, curr);
        await db.runAsync(
          `INSERT INTO wallets (id, name, type, balance, currency, color, account_number, sort_order, card_skin, is_deleted)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          cleanWalletId,
          clampImportStr(w.name.trim(), 80, 'Account'),
          clampImportStr(w.type || 'bank', 40, 'bank'),
          sanitizeImportFiniteBalance(w.balance ?? 0, curr),
          curr,
          clampImportStr(w.color || '#CC785C', 32, '#CC785C'),
          clampImportStr(w.accountNumber || '', 60),
          Number.isFinite(Number(w.sortOrder)) ? Math.round(Number(w.sortOrder)) : 0,
          clampImportStr(w.cardSkin || '', 48)
        );
      }

      // Restore soft-deleted wallet stubs for archived transactions so FK constraints are satisfied
      for (const stub of deletedWalletStubs.values()) {
        await db.runAsync(
          `INSERT OR IGNORE INTO wallets (id, name, type, balance, currency, color, account_number, sort_order, is_deleted)
           VALUES (?, ?, 'bank', 0, ?, '#CC785C', '', 999, 1)`,
          clampImportStr(stub.id, 120),
          stub.name,
          stub.currency
        );
      }

      // Restore pockets
      for (const p of pockets) {
        const cleanPocketWalletId = clampImportStr(p.walletId, 120);
        const pCurr = walletCurrencyMap.get(cleanPocketWalletId) || 'IDR';
        await db.runAsync(
          `INSERT INTO pockets (id, wallet_id, name, balance, target_amount, icon, color)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          clampImportStr(p.id, 120),
          cleanPocketWalletId,
          clampImportStr(p.name.trim(), 80, 'Pocket'),
          sanitizeImportNonNegative(p.balance ?? 0, pCurr),
          sanitizeImportNonNegative(p.targetAmount ?? 0, pCurr),
          clampImportStr(p.icon || 'Briefcase', 60, 'Briefcase'),
          clampImportStr(p.color || '#CC785C', 32, '#CC785C')
        );
      }

      // Clear categories before restoring so pre-existing timestamp-ID defaults never duplicate or leak
      await db.runAsync('DELETE FROM categories');
      if (categoriesList.length > 0) {
        for (const c of categoriesList) {
          await db.runAsync(
            `INSERT OR REPLACE INTO categories (id, name, type, icon, color, is_default)
             VALUES (?, ?, ?, ?, ?, ?)`,
            clampImportStr(c.id, 120),
            clampImportStr(c.name.trim(), 60, 'Others'),
            c.type === 'income' ? 'income' : 'expense',
            clampImportStr(c.icon || 'HelpCircle', 60, 'HelpCircle'),
            clampImportStr(c.color || '#CC785C', 32, '#CC785C'),
            c.isDefault ? 1 : 0
          );
        }
      } else {
        await seedDefaultCategories(db, true);
      }
      await removeSystemTransferCategory(db);
      // Categories came from the backup, so never re-add defaults the user deleted
      await db.runAsync(
        "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('defaults_seeded_v1', '1')"
      );

      // Restore transactions
      for (const tx of transactions) {
        const cleanTxId = clampImportStr(tx.id, 120);
        const rawPairId = tx.transferPairId || tx.transfer_pair_id || null;
        const cleanPairId = typeof rawPairId === 'string' && rawPairId ? clampImportStr(rawPairId, 120) : null;
        const rawParentLentId = tx.lentParentTxId || tx.lent_parent_tx_id || null;
        const cleanParentLentId =
          typeof rawParentLentId === 'string' && rawParentLentId ? clampImportStr(rawParentLentId, 120) : null;
        const cleanTxWalletId = clampImportStr(tx.walletId, 120);
        const rawTxPocketId = clampImportStr(tx.pocketId || '', 120);
        const safeTxPocketId =
          rawTxPocketId && pocketWalletMap.get(rawTxPocketId) === cleanTxWalletId ? rawTxPocketId : '';
        const txCurr = validatedWalletCurrency.get(cleanTxWalletId) || sanitizeImportCurrency(tx.currency);
        const rawRate = Number(tx.exchangeRate || tx.exchange_rate);
        const safeRate =
          Number.isFinite(rawRate) && rawRate > 0 && rawRate <= 1e9 ? rawRate : 0;
        const rawLentStatus = String(
          tx.lentStatus || tx.lent_status || (tx.isLent || tx.is_lent ? 'unsettled' : 'settled')
        );
        const safeLentStatus =
          rawLentStatus === 'unsettled' || rawLentStatus === 'partial' || rawLentStatus === 'settled'
            ? rawLentStatus
            : 'settled';
        await db.runAsync(
          `INSERT INTO transactions 
           (id, wallet_id, pocket_id, merchant_name, category, type, amount, currency, tax_amount, discount_amount, timestamp, payment_method, notes, image_uri, transfer_pair_id, exchange_rate, is_lent, lent_to, lent_repaid_amount, lent_status, lent_parent_tx_id, deleted_wallet_name, deleted_pocket_name, investment_asset_id, investment_action)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          cleanTxId,
          cleanTxWalletId,
          safeTxPocketId,
          clampImportStr(tx.merchantName || 'Transaction', 120, 'Transaction'),
          clampImportStr(tx.category || 'Others', 60, 'Others'),
          tx.type === 'income' ? 'income' : 'expense',
          sanitizeImportNonNegative(tx.amount ?? 0, txCurr),
          txCurr,
          sanitizeImportNonNegative(tx.taxAmount ?? 0, txCurr),
          sanitizeImportNonNegative(tx.discountAmount ?? 0, txCurr),
          clampImportStr(tx.timestamp || new Date().toISOString(), 64, new Date().toISOString()),
          clampImportStr(tx.paymentMethod || 'QRIS', 60, 'QRIS'),
          clampImportStr(tx.notes || '', 500),
          sanitizeLocalReceiptUri(tx.imageUri),
          cleanPairId && cleanPairId !== cleanTxId && txIds.has(cleanPairId) ? cleanPairId : null,
          safeRate,
          tx.isLent || tx.is_lent ? 1 : 0,
          clampImportStr(tx.lentTo || tx.lent_to || '', 100),
          sanitizeImportNonNegative(tx.lentRepaidAmount ?? tx.lent_repaid_amount ?? 0, txCurr),
          safeLentStatus,
          cleanParentLentId && cleanParentLentId !== cleanTxId && txIds.has(cleanParentLentId)
            ? cleanParentLentId
            : null,
          clampImportStr(tx.deletedWalletName || tx.deleted_wallet_name || '', 80),
          clampImportStr(tx.deletedPocketName || tx.deleted_pocket_name || '', 80),
          clampImportStr(tx.investmentAssetId || tx.investment_asset_id || '', 120) || null,
          tx.investmentAction === 'buy' || tx.investmentAction === 'sell'
            ? tx.investmentAction
            : tx.investment_action === 'buy' || tx.investment_action === 'sell'
              ? tx.investment_action
              : null
        );
      }

      // Restore transaction items
      for (const it of items) {
        const rawQty = Number(it.quantity);
        const safeQty = Number.isFinite(rawQty) && rawQty > 0 && rawQty <= 1e6 ? rawQty : 1;
        await db.runAsync(
          `INSERT INTO transaction_items (id, transaction_id, name, quantity, unit_price, total_price, category)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          clampImportStr(it.id, 120),
          clampImportStr(it.transactionId, 120),
          clampImportStr(it.name || 'Item', 160, 'Item'),
          safeQty,
          sanitizeImportNonNegative(it.unitPrice ?? 0, 'USD'),
          sanitizeImportNonNegative(it.totalPrice ?? 0, 'USD'),
          clampImportStr(it.category || '', 60)
        );
      }

      // Restore investment assets (optional for backwards compatibility with older backups)
      for (const inv of investmentAssets) {
        const invType = normalizeInvestmentType(inv.type);
        const invCurr = invType === 'deposit' ? 'IDR' : sanitizeImportCurrency(inv.currency);
        const rawLinkedId = typeof inv.linkedWalletId === 'string' ? clampImportStr(inv.linkedWalletId, 120) : '';
        const safeLinkedId = rawLinkedId && walletIds.has(rawLinkedId) ? rawLinkedId : '';
        const safeStartDate = invType === 'deposit' ? sanitizeDepositIsoDate(inv.startDate) : '';
        const safeMaturityDate = invType === 'deposit' ? sanitizeDepositIsoDate(inv.maturityDate) : '';
        const safeTenorDays =
          invType === 'deposit'
            ? sanitizeDepositTenorDays(inv.tenorDays, safeStartDate, safeMaturityDate)
            : 0;
        await db.runAsync(
          `INSERT INTO investment_assets
             (id, name, type, platform, currency, quantity, unit_label, cost_basis, current_value, linked_wallet_id, notes, updated_at, interest_rate, tax_rate, start_date, maturity_date, tenor_days, rollover_mode)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          clampImportStr(inv.id, 120),
          clampImportStr(inv.name.trim(), 80, 'Asset'),
          invType,
          clampImportStr(inv.platform || '', 60),
          invCurr,
          sanitizeImportNonNegative(inv.quantity ?? 0, 'USD'),
          clampImportStr(inv.unitLabel || '', 20),
          sanitizeImportNonNegative(inv.costBasis ?? 0, invCurr),
          sanitizeImportNonNegative(inv.currentValue ?? 0, invCurr),
          safeLinkedId,
          clampImportStr(inv.notes || '', 300),
          clampImportStr(inv.updatedAt || new Date().toISOString(), 64, new Date().toISOString()),
          invType === 'deposit' ? sanitizeDepositRate(inv.interestRate) : 0,
          invType === 'deposit' ? sanitizeDepositRate(inv.taxRate) : 0,
          safeStartDate,
          safeMaturityDate,
          safeTenorDays,
          invType === 'deposit' ? normalizeDepositRolloverModeDb(inv.rolloverMode) : 'non_aro'
        );
      }

      if (Array.isArray(data.investmentSnapshots)) {
        for (const snap of data.investmentSnapshots.slice(0, 20000)) {
          if (!snap || typeof snap !== 'object') continue;
          const cleanAssetId = clampImportStr(snap.assetId, 120);
          if (!cleanAssetId || !investmentIds.has(cleanAssetId)) continue;
          const safeDate = sanitizeDepositIsoDate(snap.snapshotDate);
          if (!safeDate) continue;
          const rawVal = Number(snap.value);
          const safeVal = Number.isFinite(rawVal) && rawVal >= 0 && rawVal <= 1e14 ? rawVal : 0;
          const rawUnit = Number(snap.unitPrice);
          const safeUnit = roundSnapshotUnitPrice(rawUnit);
          const rawQty = Number(snap.quantity);
          const safeQty =
            Number.isFinite(rawQty) && rawQty >= 0 && rawQty <= 1e12
              ? Math.round(rawQty * 1e6) / 1e6
              : 0;
          await upsertInvestmentSnapshotRow(db, {
            assetId: cleanAssetId,
            snapshotDate: safeDate,
            recordedAt: clampImportStr(snap.recordedAt || `${safeDate}T00:00:00.000Z`, 64, `${safeDate}T00:00:00.000Z`),
            value: safeVal,
            unitPrice: safeUnit,
            quantity: safeQty,
            source: normalizeSnapshotSource(snap.source),
          });
        }
      }

      await migrateCategoriesV2(db);
      await migrateCategoryIcons(db);

      // Re-store the snapshot so an accidental restore can be undone
      if (previousSnapshot) {
        await db.runAsync(
          'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
          PRE_RESTORE_KEY,
          previousSnapshot
        );
        await db.runAsync(
          'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
          PRE_RESTORE_REASON_KEY,
          previousReason
        );
      }
    });
  } catch (err: any) {
    const message = String(err?.message || '');
    if (message.includes('FOREIGN KEY') || message.includes('constraint')) {
      throw new Error(
        'This backup is inconsistent, so nothing was changed. Your current data is safe.'
      );
    }
    throw new Error(message || 'Failed to restore the backup. Nothing was changed.');
  }
}

// Wipe all user transactions, accounts, and pockets, resetting to fresh state.
// Preserves a pre-wipe recovery snapshot (unless DB is already empty, in which case any existing
// recovery snapshot is preserved) and keeps device-local auto-backup config + empty-guard metadata intact.
export async function wipeAllData(): Promise<void> {
  const db = await getDatabase();
  let preWipeSnapshot = '';
  let existingSnapshot = '';
  let existingReason: 'restore' | 'wipe' = 'restore';

  try {
    const [wallets, pockets, transactions, investmentAssets, prevSnap, prevReason] =
      await Promise.all([
        getWallets(),
        getPockets(),
        getTransactions(),
        getInvestmentAssets(),
        getSetting(PRE_RESTORE_KEY, ''),
        getSetting(PRE_RESTORE_REASON_KEY, 'restore'),
      ]);
    existingSnapshot = prevSnap;
    existingReason = prevReason === 'wipe' ? 'wipe' : 'restore';
    const hasMeaningfulData =
      transactions.length > 0 ||
      investmentAssets.length > 0 ||
      pockets.length > 0 ||
      wallets.length > 1 ||
      wallets.some((w) => Math.abs(Number(w.balance) || 0) >= 0.01);
    if (hasMeaningfulData) {
      preWipeSnapshot = await exportAllData();
    }
  } catch {
    preWipeSnapshot = '';
  }

  await withSerializedTransaction(db, async () => {
    await db.runAsync('DELETE FROM transaction_items');
    await db.runAsync('DELETE FROM transactions');
    await db.runAsync('DELETE FROM pockets');
    await db.runAsync('DELETE FROM wallets');
    await db.runAsync('DELETE FROM categories');
    await db.runAsync('DELETE FROM investment_snapshots');
    await db.runAsync('DELETE FROM investment_assets');
    await db.runAsync(
      "DELETE FROM app_settings WHERE key != 'ai_disclosure_accepted' AND key NOT LIKE 'auto_backup_%'"
    );

    // Restore factory categories and a clean default account
    await seedDefaultCategories(db, true);
    await removeSystemTransferCategory(db);

    const defaultWalletId = 'w_primary_' + Date.now();
    await db.runAsync(
      `INSERT INTO wallets (id, name, type, balance, currency, color, account_number)
       VALUES (?, 'Main Account', 'bank', 0, 'IDR', '#CC785C', '')`,
      defaultWalletId
    );

    const snapshotToKeep = preWipeSnapshot || existingSnapshot;
    const reasonToKeep: 'restore' | 'wipe' = preWipeSnapshot ? 'wipe' : existingReason;
    if (snapshotToKeep) {
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        PRE_RESTORE_KEY,
        snapshotToKeep
      );
      await db.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
        PRE_RESTORE_REASON_KEY,
        reasonToKeep
      );
    }
  });
  // Only delete local receipt photos when no recovery snapshot is retained;
  // otherwise Undo Last Wipe would restore transactions with broken photo links.
  if (!preWipeSnapshot && !existingSnapshot) {
    await clearAllReceiptImages();
  }
}

// ---------------------------------------------------------------
// Restore & Wipe safety net: keep the data that existed right before
// an import or wipe so accidental resets can be undone from Settings.
// ---------------------------------------------------------------
const PRE_RESTORE_KEY = '__pre_restore_snapshot';
const PRE_RESTORE_REASON_KEY = '__pre_restore_reason';

export interface PreRestoreSnapshotInfo {
  available: boolean;
  reason: 'restore' | 'wipe';
}

export async function getPreRestoreSnapshotInfo(): Promise<PreRestoreSnapshotInfo> {
  const [snapshot, rawReason] = await Promise.all([
    getSetting(PRE_RESTORE_KEY, ''),
    getSetting(PRE_RESTORE_REASON_KEY, 'restore'),
  ]);
  return {
    available: snapshot.trim().length > 2,
    reason: rawReason === 'wipe' ? 'wipe' : 'restore',
  };
}

export async function restorePreRestoreSnapshot(): Promise<void> {
  const snapshot = await getSetting(PRE_RESTORE_KEY, '');
  if (!snapshot) throw new Error('No previous data snapshot is available.');
  // Keep the snapshot itself so the undo stays repeatable
  await importAllData(snapshot, { skipSnapshot: true });
}
