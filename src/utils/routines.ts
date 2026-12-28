import type { RoutineBundle, RoutineItem, TransactionType } from '../services/database';
import { isReservedTransferCategory } from '../types';

export const WEEKDAYS = [1, 2, 3, 4, 5];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const WEEKENDS = [0, 6];

export const DAY_LABELS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DAY_LABELS_TINY = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export const ROUTINE_EXPENSE_ICONS = [
  'Bus',
  'mci:train',
  'mci:motorbike',
  'Car',
  'CircleParking',
  'Fuel',
  'mci:credit-card-wireless-outline',
  'Coffee',
  'Utensils',
  'Briefcase',
  'ShoppingCart',
  'Home',
  'Zap',
  'Wifi',
  'Receipt',
  'Dumbbell',
  'HeartPulse',
  'Tag',
] as const;

export const ROUTINE_INCOME_ICONS = [
  'Banknote',
  'DollarSign',
  'CircleDollarSign',
  'HandCoins',
  'Coins',
  'PiggyBank',
  'Wallet',
  'mci:wallet-plus-outline',
  'TrendingUp',
  'mci:sack-percent',
  'Award',
  'Gift',
] as const;

export const ROUTINE_ICONS = [
  ...ROUTINE_EXPENSE_ICONS,
  ...ROUTINE_INCOME_ICONS,
] as const;

export interface RoutineTemplateItem {
  merchantName: string;
  amount: number;
  type: TransactionType;
  category: string;
  paymentMethod: string;
  notes: string;
}

export interface RoutineTemplate {
  key: string;
  label: string;
  name: string;
  icon: string;
  activeDays: number[];
  items: RoutineTemplateItem[];
}

export const ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    key: 'commute',
    label: 'Commute (KRL · MRT · Parkir)',
    name: 'Work Commute',
    icon: 'Bus',
    activeDays: [...WEEKDAYS],
    items: [
      {
        merchantName: 'KRL Commuter Line',
        amount: 6000,
        type: 'expense',
        category: 'Transport',
        paymentMethod: 'E-Money',
        notes: 'Commute PP',
      },
      {
        merchantName: 'MRT Jakarta',
        amount: 14000,
        type: 'expense',
        category: 'Transport',
        paymentMethod: 'E-Money',
        notes: 'Commute PP',
      },
      {
        merchantName: 'Parkir Stasiun',
        amount: 10000,
        type: 'expense',
        category: 'Transport',
        paymentMethod: 'QRIS',
        notes: 'Parkir harian',
      },
    ],
  },
  {
    key: 'office_meals',
    label: 'Office Coffee & Lunch',
    name: 'Office Day',
    icon: 'Coffee',
    activeDays: [...WEEKDAYS],
    items: [
      {
        merchantName: 'Morning Coffee',
        amount: 25000,
        type: 'expense',
        category: 'Coffee & Snacks',
        paymentMethod: 'QRIS',
        notes: 'Daily coffee',
      },
      {
        merchantName: 'Office Lunch',
        amount: 45000,
        type: 'expense',
        category: 'Food & Dining',
        paymentMethod: 'QRIS',
        notes: 'Weekday lunch',
      },
    ],
  },
];

export function normalizeActiveDays(days: unknown): number[] {
  if (!Array.isArray(days)) return [...WEEKDAYS];
  const unique = new Set<number>();
  for (const d of days) {
    const n = Number(d);
    if (Number.isInteger(n) && n >= 0 && n <= 6) {
      unique.add(n);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function formatRoutineSchedule(activeDays: number[]): string {
  const days = normalizeActiveDays(activeDays);
  if (days.length === 0) return 'Manual only';
  if (days.length === 7) return 'Every day';
  if (days.length === 5 && days.every((d, i) => d === WEEKDAYS[i])) return 'Mon–Fri';
  if (days.length === 2 && days[0] === 0 && days[1] === 6) return 'Sat–Sun';
  return days.map((d) => DAY_LABELS_SHORT[d]).join(', ');
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return new Date().getDay();
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
    return new Date().getDay();
  }
  return dt.getDay();
}

export function isRoutineActiveOnDate(routine: Pick<RoutineBundle, 'activeDays'>, dateStr: string): boolean {
  const days = normalizeActiveDays(routine.activeDays);
  if (days.length === 0) return false;
  return days.includes(getDayOfWeekFromDateStr(dateStr));
}

export function isRoutineLoggedOnDate(
  routine: Pick<RoutineBundle, 'lastRunDate' | 'runHistoryDates'>,
  dateStr: string
): boolean {
  if (!dateStr) return false;
  if (Array.isArray(routine.runHistoryDates) && routine.runHistoryDates.includes(dateStr)) {
    return true;
  }
  return routine.lastRunDate === dateStr;
}

export function mergeRunHistoryDates(existing: string[] | undefined, newDateStr: string): string[] {
  const set = new Set<string>();
  if (Array.isArray(existing)) {
    for (const d of existing) {
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
        set.add(d);
      }
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(newDateStr)) {
    set.add(newDateStr);
  }
  return Array.from(set).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)).slice(0, 60);
}

export function buildRoutineTimestamp(dateStr: string, itemIndex: number = 0): string {
  const now = new Date();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  let dt: Date;
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    dt = new Date(y, mo - 1, d, now.getHours(), now.getMinutes(), now.getSeconds(), 0);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
      dt = new Date();
    }
  } else {
    dt = new Date();
  }
  // Offset each item by +1s so batch items preserve predictable chronological order in History
  dt.setSeconds(dt.getSeconds() + Math.max(0, Math.min(itemIndex, 59)));
  return dt.toISOString();
}

let routineItemIdSeq = 0;

/**
 * Generate a collision-proof RoutineItem ID that remains unique across
 * modal remounts, app restarts, and rapid duplicate/add operations.
 */
export function createUniqueRoutineItemId(
  existingIds?: ReadonlySet<string> | readonly string[],
  prefix: string = 'ritem'
): string {
  const taken =
    existingIds instanceof Set
      ? existingIds
      : new Set<string>(existingIds || []);
  const cleanPrefix = (prefix || 'ritem').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'ritem';
  let candidate = '';
  do {
    routineItemIdSeq += 1;
    const ts = Date.now().toString(36);
    const seq = routineItemIdSeq.toString(36);
    const rand = Math.random().toString(36).slice(2, 8);
    candidate = `${cleanPrefix}_${ts}_${seq}_${rand}`.slice(0, 120);
  } while (taken.has(candidate));
  return candidate;
}

/**
 * Deterministically resolve a duplicate item ID while keeping the first occurrence intact.
 * Used when sanitizing previously persisted routines that may already contain colliding IDs.
 */
export function resolveUniqueRoutineItemId(rawId: string, seenIds: Set<string>): string {
  const base = (rawId || '').trim().slice(0, 120) || createUniqueRoutineItemId(seenIds, 'ritem');
  if (!seenIds.has(base)) {
    seenIds.add(base);
    return base;
  }
  let suffix = 2;
  let candidate = `${base.slice(0, 110)}__${suffix}`;
  while (seenIds.has(candidate)) {
    suffix += 1;
    candidate = `${base.slice(0, 110)}__${suffix}`;
  }
  seenIds.add(candidate);
  return candidate;
}

export function sanitizeRoutineItem(raw: any, fallbackIndex: number): RoutineItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const merchantName = String(raw.merchantName || '').trim().slice(0, 100);
  if (!merchantName) return null;
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e14) return null;
  const walletId = String(raw.walletId || '').trim().slice(0, 120);
  if (!walletId) return null;
  const pocketId = typeof raw.pocketId === 'string' && raw.pocketId.trim()
    ? raw.pocketId.trim().slice(0, 120)
    : undefined;
  const rawCategory = String(raw.category || 'Others').trim().slice(0, 60) || 'Others';
  const category = isReservedTransferCategory(rawCategory) ? 'Others' : rawCategory;
  const type: TransactionType = raw.type === 'income' ? 'income' : 'expense';
  const paymentMethod = String(raw.paymentMethod || 'QRIS').trim().slice(0, 60) || 'QRIS';
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 200) : '';
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 120)
      : createUniqueRoutineItemId(undefined, `ritem_${fallbackIndex}`);

  return {
    id,
    merchantName,
    amount,
    type,
    category,
    walletId,
    pocketId,
    paymentMethod,
    notes: notes || undefined,
  };
}

export function sanitizeRoutineBundle(raw: any, fallbackIndex: number = 0): RoutineBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, 60);
  if (!name) return null;
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, 20) : [];
  const items: RoutineItem[] = [];
  const seenItemIds = new Set<string>();
  rawItems.forEach((it: any, idx: number) => {
    const clean = sanitizeRoutineItem(it, idx);
    if (clean) {
      items.push({
        ...clean,
        id: resolveUniqueRoutineItemId(clean.id, seenItemIds),
      });
    }
  });
  if (items.length === 0) return null;

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 120)
      : `routine_${Date.now()}_${fallbackIndex}`;
  const icon =
    typeof raw.icon === 'string' && raw.icon.trim()
      ? raw.icon.trim().slice(0, 60)
      : 'Bus';
  const activeDays = normalizeActiveDays(raw.activeDays);
  const runHistoryDates = Array.isArray(raw.runHistoryDates)
    ? Array.from(
        new Set<string>(
          (raw.runHistoryDates as unknown[]).filter(
            (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
          ),
        ),
      )
        .sort((a, b) => b.localeCompare(a))
        .slice(0, 60)
    : [];
  const lastRunDate =
    typeof raw.lastRunDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastRunDate)
      ? raw.lastRunDate
      : runHistoryDates[0];
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim()
      ? raw.createdAt.trim().slice(0, 64)
      : new Date().toISOString();

  return {
    id,
    name,
    icon,
    activeDays,
    items,
    lastRunDate,
    runHistoryDates,
    createdAt,
  };
}
