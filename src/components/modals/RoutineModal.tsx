import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Trash2,
  Check,
  Copy,
  ChevronRight,
  Building2,
  Banknote,
  Smartphone,
  CreditCard,
  TrendingUp,
  Layers,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Pocket,
  Category,
  RoutineBundle,
  RoutineItem,
  TransactionType,
  CurrencyType,
  CategoryIconContext,
  filterSelectableCategories,
} from '../../types';
import { PAYMENT_METHODS } from '../../constants/presets';
import { resolveCardSkin } from '../../constants/cardSkins';
import {
  ROUTINE_EXPENSE_ICONS,
  ROUTINE_INCOME_ICONS,
  ROUTINE_TEMPLATES,
  RoutineTemplate,
  createUniqueRoutineItemId,
  resolveUniqueRoutineItemId,
} from '../../utils/routines';
import {
  formatCurrency,
  parseAmount,
  formatCurrencyNumberForInput,
  convertAmountInputForCurrency,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { StableTextInput } from '../StableTextInput';
import { CategoryIcon } from '../CategoryIcon';
import { PaymentMethodIcon } from '../PaymentMethodIcon';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  AnimatedChevron,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';
import { CustomAlertModal } from '../CustomAlertModal';

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

interface RoutineModalProps {
  visible: boolean;
  routine: RoutineBundle | null;
  wallets: Wallet[];
  pockets: Pocket[];
  categories: Category[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  exchangeRate?: number;
  getCategoryIconName: (
    category: string,
    type?: TransactionType,
    context?: CategoryIconContext
  ) => string;
  onSave: (routine: RoutineBundle) => Promise<boolean> | boolean;
  onDelete?: (routineId: string) => Promise<boolean> | boolean;
  onClose: (options?: { skipReturn?: boolean }) => void;
}

interface DraftRoutineItem {
  id: string;
  merchantName: string;
  amountStr: string;
  type: TransactionType;
  category: string;
  walletId: string;
  pocketId: string;
  paymentMethod: string;
  notes: string;
}

const MAX_ROUTINE_ITEMS = 20;

const isIncomeRoutineIcon = (iconName: string): boolean =>
  (ROUTINE_INCOME_ICONS as readonly string[]).includes(iconName);

export const RoutineModal: React.FC<RoutineModalProps> = ({
  visible,
  routine,
  wallets,
  pockets,
  categories,
  activeCurrency,
  privacyMode,
  exchangeRate,
  getCategoryIconName,
  onSave,
  onDelete,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const defaultWallet = useMemo(() => {
    return wallets.find((w) => w.currency === activeCurrency) || wallets[0] || null;
  }, [wallets, activeCurrency]);

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  const pocketById = useMemo(() => {
    const map = new Map<string, Pocket>();
    pockets.forEach((p) => map.set(p.id, p));
    return map;
  }, [pockets]);

  const expenseCategories = useMemo(
    () => filterSelectableCategories(categories, 'expense'),
    [categories]
  );
  const incomeCategories = useMemo(
    () => filterSelectableCategories(categories, 'income'),
    [categories]
  );

  const resolveCategory = useCallback(
    (preferred: string, type: TransactionType): string => {
      const list = type === 'income' ? incomeCategories : expenseCategories;
      const match = list.find((c) => c.name.toLowerCase() === preferred.toLowerCase());
      if (match) return match.name;
      return list[0]?.name || (type === 'income' ? 'Salary' : 'Others');
    },
    [expenseCategories, incomeCategories]
  );

  const createEmptyItem = useCallback(
    (seed?: Partial<DraftRoutineItem>, explicitId?: string): DraftRoutineItem => {
      const wId =
        seed?.walletId && walletById.has(seed.walletId)
          ? seed.walletId
          : defaultWallet?.id || '';
      const validPocketId =
        seed?.pocketId &&
        pockets.some((p) => p.id === seed.pocketId && p.walletId === wId)
          ? seed.pocketId
          : '';
      const nextType: TransactionType = seed?.type === 'income' ? 'income' : 'expense';
      return {
        id: explicitId || createUniqueRoutineItemId(undefined, 'ritem_draft'),
        merchantName: '',
        amountStr: '',
        type: nextType,
        category: resolveCategory(seed?.category || 'Transport', nextType),
        walletId: wId,
        pocketId: validPocketId,
        paymentMethod: seed?.paymentMethod || 'QRIS',
        notes: '',
      };
    },
    [walletById, defaultWallet, pockets, resolveCategory]
  );

  const [name, setName] = useState<string>('');
  const [icon, setIcon] = useState<string>('Bus');
  const [iconPickerOpen, setIconPickerOpen] = useState<boolean>(false);
  const [iconTab, setIconTab] = useState<'expense' | 'income'>('expense');
  const [items, setItems] = useState<DraftRoutineItem[]>([]);
  const [editingItemDraft, setEditingItemDraft] = useState<DraftRoutineItem | null>(null);
  const [editingItemIsNew, setEditingItemIsNew] = useState<boolean>(false);
  const [insertAfterItemId, setInsertAfterItemId] = useState<string | null>(null);
  const [editingAmountOpen, setEditingAmountOpen] = useState<boolean>(false);
  const [itemMoreOpen, setItemMoreOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  const displayItemDraft = useLastDefined(editingItemDraft);
  const activeDraftForSheets = editingItemDraft || displayItemDraft;

  const activeAmountCurrency: CurrencyType = useMemo(() => {
    if (!activeDraftForSheets) return activeCurrency;
    return walletById.get(activeDraftForSheets.walletId)?.currency || activeCurrency;
  }, [activeDraftForSheets, walletById, activeCurrency]);

  const closeItemEditor = useCallback(() => {
    Keyboard.dismiss();
    setEditingItemDraft(null);
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
    setEditingAmountOpen(false);
    setItemMoreOpen(false);
  }, []);

  const updateEditingDraft = useCallback((patch: Partial<DraftRoutineItem>) => {
    setEditingItemDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  useSyncOnChange([visible, routine], () => {
    if (!visible) {
      setEditingItemDraft(null);
      setEditingItemIsNew(false);
      setInsertAfterItemId(null);
      setEditingAmountOpen(false);
      setItemMoreOpen(false);
      setIconPickerOpen(false);
      setSaving(false);
      setDeleting(false);
      return;
    }

    if (routine) {
      const nextIcon = routine.icon || 'Bus';
      setName(routine.name);
      setIcon(nextIcon);
      setIconTab(isIncomeRoutineIcon(nextIcon) ? 'income' : 'expense');
      const seenLoadedIds = new Set<string>();
      const drafts: DraftRoutineItem[] = routine.items.map((it) => {
        const w = walletById.get(it.walletId);
        const curr: CurrencyType = w?.currency || activeCurrency;
        const maxDigits = curr === 'IDR' ? 13 : 9;
        const itemType: TransactionType = it.type === 'income' ? 'income' : 'expense';
        const validCats = itemType === 'income' ? incomeCategories : expenseCategories;
        const matchedCat = validCats.find(
          (c) => c.name.toLowerCase() === (it.category || '').trim().toLowerCase()
        );
        return {
          id: resolveUniqueRoutineItemId(it.id, seenLoadedIds),
          merchantName: it.merchantName,
          amountStr: it.amount > 0 ? formatCurrencyNumberForInput(it.amount, curr, maxDigits) : '',
          type: itemType,
          category: matchedCat ? matchedCat.name : validCats[0]?.name || 'Others',
          walletId: w ? w.id : defaultWallet?.id || '',
          pocketId:
            w && it.pocketId && pockets.some((p) => p.id === it.pocketId && p.walletId === w.id)
              ? it.pocketId
              : '',
          paymentMethod: it.paymentMethod || 'QRIS',
          notes: it.notes || '',
        };
      });
      setItems(drafts);
    } else {
      setName('');
      setIcon('Bus');
      setIconTab('expense');
      setItems([]);
    }
    setIconPickerOpen(false);
    setEditingItemDraft(null);
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
    setEditingAmountOpen(false);
    setSaving(false);
    setDeleting(false);
  });

  const handleApplyTemplate = useCallback(
    (tpl: RoutineTemplate) => {
      AppHaptics.selection();
      const wId = defaultWallet?.id || '';
      const curr: CurrencyType = defaultWallet?.currency || 'IDR';
      const maxDigits = curr === 'IDR' ? 13 : 9;
      const usedTplIds = new Set<string>();
      const nextItems: DraftRoutineItem[] = tpl.items.map((t) => {
        const amt =
          curr === 'USD' ? Math.max(1, Math.round((t.amount / 16000) * 100) / 100) : t.amount;
        const nextId = createUniqueRoutineItemId(usedTplIds, `ritem_tpl_${tpl.key}`);
        usedTplIds.add(nextId);
        return {
          id: nextId,
          merchantName: t.merchantName,
          amountStr: formatCurrencyNumberForInput(amt, curr, maxDigits),
          type: t.type,
          category: resolveCategory(t.category, t.type),
          walletId: wId,
          pocketId: '',
          paymentMethod: t.paymentMethod,
          notes: t.notes,
        };
      });
      setName(tpl.name);
      setIcon(tpl.icon);
      setIconTab(isIncomeRoutineIcon(tpl.icon) ? 'income' : 'expense');
      setItems(nextItems);
    },
    [defaultWallet, resolveCategory]
  );

  const handleOpenAddItem = () => {
    if (items.length >= MAX_ROUTINE_ITEMS) {
      showAlert('Item Limit Reached', `A routine can hold up to ${MAX_ROUTINE_ITEMS} items.`, undefined, 'warning');
      return;
    }
    if (wallets.length === 0) {
      showAlert('No Account', 'Create at least one account before adding routine items.', undefined, 'warning');
      return;
    }
    AppHaptics.light();
    Keyboard.dismiss();
    const last = items[items.length - 1];
    const nextId = createUniqueRoutineItemId(
      items.map((it) => it.id),
      'ritem_add'
    );
    const nextItem = createEmptyItem(last, nextId);
    setEditingItemDraft(nextItem);
    setEditingItemIsNew(true);
    setInsertAfterItemId(null);
    setItemMoreOpen(false);
  };

  const handleOpenEditItem = (item: DraftRoutineItem) => {
    AppHaptics.light();
    Keyboard.dismiss();
    setEditingItemDraft({ ...item });
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
    setItemMoreOpen(Boolean(item.notes.trim()));
  };

  const handleDuplicateItem = (source: DraftRoutineItem) => {
    if (items.length >= MAX_ROUTINE_ITEMS) {
      showAlert('Item Limit Reached', `A routine can hold up to ${MAX_ROUTINE_ITEMS} items.`, undefined, 'warning');
      return;
    }
    AppHaptics.selection();
    Keyboard.dismiss();
    const cloned: DraftRoutineItem = {
      ...source,
      id: createUniqueRoutineItemId(
        items.map((it) => it.id),
        'ritem_dup'
      ),
    };
    setEditingItemDraft(cloned);
    setEditingItemIsNew(true);
    setInsertAfterItemId(source.id);
    setItemMoreOpen(Boolean(source.notes.trim()));
  };

  const handleCommitItemDraft = () => {
    if (!editingItemDraft) return;
    Keyboard.dismiss();
    const mName = editingItemDraft.merchantName.trim();
    if (!mName) {
      showAlert('Missing Item Name', 'Please enter a name (e.g. KRL, MRT, Parkir).', undefined, 'warning');
      return;
    }
    const w = walletById.get(editingItemDraft.walletId);
    if (!w) {
      showAlert('Missing Account', 'Please select an account for this item.', undefined, 'warning');
      return;
    }
    const parsed = roundCurrencyAmount(parseAmount(editingItemDraft.amountStr, w.currency), w.currency);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showAlert('Invalid Amount', 'Please enter an amount greater than 0.', undefined, 'warning');
      return;
    }

    const cleanDraft: DraftRoutineItem = {
      ...editingItemDraft,
      merchantName: mName,
      notes: editingItemDraft.notes.trim(),
    };

    if (editingItemIsNew) {
      setItems((prev) => {
        const existingIds = new Set(prev.map((it) => it.id));
        const safeDraft: DraftRoutineItem = existingIds.has(cleanDraft.id)
          ? { ...cleanDraft, id: createUniqueRoutineItemId(existingIds, 'ritem') }
          : cleanDraft;
        if (insertAfterItemId) {
          const idx = prev.findIndex((it) => it.id === insertAfterItemId);
          if (idx >= 0) {
            return [...prev.slice(0, idx + 1), safeDraft, ...prev.slice(idx + 1)];
          }
        }
        return [...prev, safeDraft];
      });
    } else {
      setItems((prev) => prev.map((it) => (it.id === cleanDraft.id ? cleanDraft : it)));
    }
    AppHaptics.success();
    closeItemEditor();
  };

  const handleRemoveEditingItem = () => {
    if (!editingItemDraft || editingItemIsNew) return;
    if (items.length <= 1) {
      showAlert('At Least One Item', 'A routine must contain at least one transaction item.', undefined, 'warning');
      return;
    }
    AppHaptics.light();
    const targetId = editingItemDraft.id;
    setItems((prev) => prev.filter((it) => it.id !== targetId));
    closeItemEditor();
  };

  const totalsSplit = useMemo(() => {
    const income: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    const expense: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    items.forEach((it) => {
      const curr: CurrencyType = walletById.get(it.walletId)?.currency || activeCurrency;
      const val = parseAmount(it.amountStr, curr);
      if (Number.isFinite(val) && val > 0) {
        const bucket = it.type === 'income' ? income : expense;
        bucket[curr] = roundCurrencyAmount(bucket[curr] + val, curr);
      }
    });
    return { income, expense };
  }, [items, walletById, activeCurrency]);

  const accountDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return wallets.map((w) => {
      const skin = resolveCardSkin(w);
      const bg = skin.gradient[0] || w.color || Palette.primary;
      const fg = skin.isDarkBackground ? Palette.white : skin.primaryText;
      return {
        value: w.id,
        label: w.name,
        subtitle: w.type || 'Account',
        rightText: formatCurrency(w.balance, w.currency, privacyMode),
        icon: renderAccountTypeIcon(w.type, 14, fg),
        iconBg: bg,
      };
    });
  }, [wallets, privacyMode]);

  const paymentDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return PAYMENT_METHODS.map((method) => ({
      value: method,
      label: method,
      icon: <PaymentMethodIcon method={method} size={14} color={Palette.ink} />,
      iconBg: Palette.surfaceSoft,
    }));
  }, []);

  const handleSave = async () => {
    if (saving || deleting) return;
    Keyboard.dismiss();

    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert('Missing Name', 'Please give this routine a name (e.g. Work Commute).', undefined, 'warning');
      return;
    }
    if (wallets.length === 0) {
      showAlert('No Account', 'Create at least one account before setting up a routine.', undefined, 'warning');
      return;
    }
    if (items.length === 0) {
      showAlert('No Items Yet', 'Add at least one transaction item (or pick a template).', undefined, 'warning');
      return;
    }

    const builtItems: RoutineItem[] = [];
    const seenSaveIds = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const mName = it.merchantName.trim();
      if (!mName) {
        handleOpenEditItem(it);
        showAlert('Missing Item Name', `Please enter a name for item #${i + 1} (e.g. KRL, MRT, Parkir).`, undefined, 'warning');
        return;
      }
      const w = walletById.get(it.walletId);
      if (!w) {
        handleOpenEditItem(it);
        showAlert('Missing Account', `Please choose an account for "${mName}".`, undefined, 'warning');
        return;
      }
      const parsed = roundCurrencyAmount(parseAmount(it.amountStr, w.currency), w.currency);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        handleOpenEditItem(it);
        showAlert('Invalid Amount', `Please enter a valid amount greater than 0 for "${mName}".`, undefined, 'warning');
        return;
      }

      builtItems.push({
        id: resolveUniqueRoutineItemId(it.id, seenSaveIds),
        merchantName: mName,
        amount: parsed,
        type: it.type,
        category: it.category || 'Others',
        walletId: w.id,
        pocketId: it.pocketId || undefined,
        paymentMethod: it.paymentMethod || 'QRIS',
        notes: it.notes.trim() || undefined,
      });
    }

    const payload: RoutineBundle = {
      id: routine?.id || `routine_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      icon: icon || 'Bus',
      activeDays: routine?.activeDays || [],
      items: builtItems,
      lastRunDate: routine?.lastRunDate,
      runHistoryDates: routine?.runHistoryDates || [],
      createdAt: routine?.createdAt || new Date().toISOString(),
    };

    setSaving(true);
    try {
      const ok = await onSave(payload);
      if (ok) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!routine || !onDelete || deleting || saving) return;
    showAlert(
      'Delete Routine',
      `Remove "${routine.name}"? Transactions you already recorded will stay in History.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              const ok = await onDelete(routine.id);
              if (ok) onClose({ skipReturn: true });
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  const isIncomeIconSelected = isIncomeRoutineIcon(icon);
  const displayedIcons = iconTab === 'income' ? ROUTINE_INCOME_ICONS : ROUTINE_EXPENSE_ICONS;

  const fmtRoutinePair = (vals: Record<CurrencyType, number>) => {
    if (vals.IDR > 0 && vals.USD > 0) {
      return `${formatCurrency(vals.IDR, 'IDR', false)} + ${formatCurrency(vals.USD, 'USD', false)}`;
    }
    return vals.USD > 0
      ? formatCurrency(vals.USD, 'USD', false)
      : formatCurrency(vals.IDR, 'IDR', false);
  };
  const hasIncomeTotal = totalsSplit.income.IDR > 0 || totalsSplit.income.USD > 0;
  const hasExpenseTotal = totalsSplit.expense.IDR > 0 || totalsSplit.expense.USD > 0;

  const formattedFooterTotal = privacyMode
    ? '••••••'
    : hasIncomeTotal && hasExpenseTotal
      ? `+${fmtRoutinePair(totalsSplit.income)} · -${fmtRoutinePair(totalsSplit.expense)}`
      : hasIncomeTotal
        ? `+${fmtRoutinePair(totalsSplit.income)}`
        : fmtRoutinePair(totalsSplit.expense);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} fullPage={true}>
      <ModalHeader
        title={routine ? 'Edit Routine' : 'New Daily Routine'}
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        extraBottomSpace={16}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Frameless Identity Row: Tap icon circle to reveal compact icon grid */}
        <View style={styles.identityBlock}>
          <View style={styles.identityRow}>
            <TouchableOpacity
              style={[
                styles.iconTriggerBtn,
                isIncomeIconSelected && styles.iconTriggerBtnIncome,
                iconPickerOpen && styles.iconTriggerBtnOpen,
              ]}
              onPress={() => {
                AppHaptics.selection();
                Keyboard.dismiss();
                triggerSmoothLayout();
                setIconPickerOpen((prev) => !prev);
              }}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Choose routine icon"
              accessibilityState={{ expanded: iconPickerOpen }}
            >
              <CategoryIcon
                name={icon}
                size={19}
                color={isIncomeIconSelected ? Palette.success : Palette.primary}
              />
            </TouchableOpacity>

            <View style={styles.nameInputCol}>
              <StableTextInput
                style={styles.nameInput}
                value={name}
                onChangeText={setName}
                placeholder="Routine name (e.g. Workday Commute)"
                placeholderTextColor={Palette.mutedSoft}
                maxLength={50}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
              />
            </View>
          </View>

          {iconPickerOpen ? (
            <AnimatedDisclosure>
              <View style={styles.iconPickerDrawer}>
                <View style={styles.iconTabRow}>
                  {(['expense', 'income'] as const).map((tab) => {
                    const active = iconTab === tab;
                    return (
                      <TouchableOpacity
                        key={tab}
                        onPress={() => {
                          AppHaptics.selection();
                          setIconTab(tab);
                        }}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.iconTabText,
                            active &&
                              (tab === 'income'
                                ? styles.iconTabTextIncome
                                : styles.iconTabTextActive),
                          ]}
                        >
                          {tab === 'expense' ? 'Expense' : 'Income'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={styles.iconGrid}>
                  {displayedIcons.map((iconName) => {
                    const selected = icon === iconName;
                    const isInc = iconTab === 'income';
                    return (
                      <TouchableOpacity
                        key={iconName}
                        style={[
                          styles.iconCell,
                          selected && (isInc ? styles.iconCellIncomeActive : styles.iconCellActive),
                        ]}
                        onPress={() => {
                          AppHaptics.selection();
                          setIcon(iconName);
                          triggerSmoothLayout();
                          setIconPickerOpen(false);
                        }}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel={`Select ${iconName} icon`}
                        accessibilityState={{ selected }}
                      >
                        <CategoryIcon
                          name={iconName}
                          size={17}
                          color={
                            selected
                              ? Palette.white
                              : isInc
                                ? Palette.success
                                : Palette.ink
                          }
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </AnimatedDisclosure>
          ) : null}
        </View>

        {/* Minimal Template Strip (Create mode only) */}
        {!routine ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.templateScroll}
            contentContainerStyle={styles.templateRow}
          >
            {ROUTINE_TEMPLATES.map((tpl) => (
              <TouchableOpacity
                key={tpl.key}
                style={styles.templateChip}
                onPress={() => handleApplyTemplate(tpl)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`Apply ${tpl.label} template`}
              >
                <CategoryIcon name={tpl.icon} size={13} color={Palette.primary} />
                <Text style={styles.templateChipText}>{tpl.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}

        {/* Open Editorial Routine Items List */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              Items {items.length > 0 ? `(${items.length})` : ''}
            </Text>
            <TouchableOpacity
              onPress={handleOpenAddItem}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Add routine item"
            >
              <Text style={styles.headerActionLink}>+ Add Item</Text>
            </TouchableOpacity>
          </View>

          {items.length === 0 ? (
            <TouchableOpacity
              style={styles.emptyEditorialRow}
              onPress={handleOpenAddItem}
              activeOpacity={0.68}
              accessibilityRole="button"
              accessibilityLabel="Add your first routine item"
            >
              <View style={[styles.itemCircle, { backgroundColor: Palette.tintExpense }]}>
                <Plus size={18} color={Palette.primary} strokeWidth={2.3} />
              </View>
              <View style={styles.itemCenter}>
                <Text style={styles.itemTitle}>Add first transaction</Text>
                <Text style={styles.itemSub}>Commute, coffee, bills, or pick a preset above</Text>
              </View>
              <ChevronRight size={15} color={Palette.mutedSoft} />
            </TouchableOpacity>
          ) : (
            <View>
              {items.map((item, idx) => {
                const itemWallet = walletById.get(item.walletId) || defaultWallet;
                const itemPocket = item.pocketId ? pocketById.get(item.pocketId) : undefined;
                const itemCurr: CurrencyType = itemWallet?.currency || activeCurrency;
                const itemAmountNum = parseAmount(item.amountStr, itemCurr);
                const isIncome = item.type === 'income';
                const isLast = idx === items.length - 1;

                return (
                  <View key={item.id}>
                    <TouchableOpacity
                      style={styles.editorialRow}
                      onPress={() => handleOpenEditItem(item)}
                      activeOpacity={0.68}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.merchantName || `item ${idx + 1}`}`}
                    >
                      <View
                        style={[
                          styles.itemCircle,
                          {
                            backgroundColor: isIncome
                              ? Palette.tintIncome
                              : Palette.surfaceSoft,
                          },
                        ]}
                      >
                        <CategoryIcon
                          name={getCategoryIconName(item.category, item.type, {
                            merchantName: item.merchantName,
                            notes: item.notes,
                          })}
                          size={17}
                          color={isIncome ? Palette.success : Palette.primary}
                        />
                      </View>

                      <View style={styles.itemCenter}>
                        <Text
                          style={[
                            styles.itemTitle,
                            !item.merchantName.trim() && { color: Palette.mutedSoft },
                          ]}
                          numberOfLines={1}
                        >
                          {item.merchantName.trim() || `Item #${idx + 1}`}
                        </Text>
                        <Text style={styles.itemSub} numberOfLines={1}>
                          {itemWallet?.name || 'No Account'}
                          {itemPocket && itemPocket.walletId === itemWallet?.id
                            ? ` · ${itemPocket.name}`
                            : ''}
                          {' · '}
                          {item.category}
                        </Text>
                      </View>

                      <View style={styles.itemRightCluster}>
                        <Text
                          style={[
                            styles.itemAmount,
                            {
                              color:
                                itemAmountNum <= 0
                                  ? Palette.mutedSoft
                                  : isIncome
                                    ? Palette.success
                                    : Palette.ink,
                            },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {itemAmountNum > 0
                            ? `${privacyMode ? '' : isIncome ? '+' : '-'}${formatCurrency(itemAmountNum, itemCurr, privacyMode)}`
                            : 'Set'}
                        </Text>

                        <TouchableOpacity
                          style={styles.duplicateIconBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            handleDuplicateItem(item);
                          }}
                          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Duplicate ${item.merchantName || `item ${idx + 1}`}`}
                        >
                          <Copy size={14} color={Palette.muted} />
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                    {!isLast ? <View style={styles.insetDivider} /> : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Progressive Disclosure: Delete Routine at bottom when editing */}
        {routine && onDelete ? (
          <TouchableOpacity
            style={[styles.deleteInlineRow, (deleting || saving) && { opacity: 0.55 }]}
            onPress={handleConfirmDelete}
            disabled={deleting || saving}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Delete routine"
          >
            {deleting ? (
              <ActivityIndicator size="small" color={Palette.error} />
            ) : (
              <Trash2 size={15} color={Palette.error} />
            )}
            <Text style={styles.deleteInlineText}>
              {deleting ? 'Deleting...' : 'Delete Routine'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </KeyboardSafeContainer>

      {!isKeyboardVisible ? (
        <View
          style={[
            styles.stickyFooter,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={styles.footerSummaryRow}>
            <Text style={styles.footerSummaryLabel}>
              Total ({items.length} {items.length === 1 ? 'item' : 'items'})
            </Text>
            <Text
              style={[
                styles.footerSummaryValue,
                !privacyMode && hasIncomeTotal && !hasExpenseTotal && { color: Palette.success },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {formattedFooterTotal}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.saveBtn, (saving || deleting) && { opacity: 0.65 }]}
            onPress={handleSave}
            disabled={saving || deleting}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={routine ? 'Save routine changes' : 'Create daily routine'}
          >
            {saving ? (
              <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
            ) : (
              <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
            )}
            <Text style={styles.saveBtnText}>
              {saving ? 'Saving...' : routine ? 'Save Routine' : 'Create Routine'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Item Editor Sheet (100% AnchoredDropdown — zero legacy nested picker modals) */}
      <BottomSheetModal
        visible={Boolean(editingItemDraft)}
        onClose={closeItemEditor}
        fullPage={true}
      >
        {activeDraftForSheets ? (() => {
          const draft = activeDraftForSheets;
          const draftWallet = walletById.get(draft.walletId) || defaultWallet;
          const draftCurr: CurrencyType = draftWallet?.currency || activeCurrency;
          const draftPockets = draftWallet
            ? pockets.filter((p) => p.walletId === draftWallet.id)
            : [];
          const draftCategories = draft.type === 'income' ? incomeCategories : expenseCategories;

          const pocketOptions: AnchoredDropdownOption[] = [
            {
              value: '',
              label: 'Main Balance',
              subtitle: 'Unallocated balance',
              icon: <Layers size={14} color={Palette.muted} />,
              iconBg: Palette.surfaceSoft,
            },
            ...draftPockets.map((p) => ({
              value: p.id,
              label: p.name,
              rightText: formatCurrency(p.balance, draftCurr, privacyMode),
              icon: (
                <CategoryIcon
                  name={p.icon || 'Briefcase'}
                  size={14}
                  color={p.color || Palette.primary}
                />
              ),
              iconBg: `${p.color || Palette.primary}18`,
            })),
          ];

          const categoryOptions: AnchoredDropdownOption[] = draftCategories.map((c) => ({
            value: c.name,
            label: c.name,
            icon: (
              <CategoryIcon
                name={c.icon}
                size={14}
                color={draft.type === 'income' ? Palette.success : Palette.primary}
              />
            ),
            iconBg: draft.type === 'income' ? Palette.tintIncome : Palette.tintExpense,
          }));

          return (
            <>
              <ModalHeader
                title={editingItemIsNew ? 'Add Routine Item' : 'Edit Routine Item'}
                onClose={closeItemEditor}
                leadingIcon="close"
              />

              <KeyboardSafeContainer
                extraBottomSpace={16}
                contentContainerStyle={styles.scrollContent}
              >
                {/* Type Toggle */}
                <View style={styles.typeSegmentRow}>
                  {(['expense', 'income'] as const).map((t) => {
                    const active = draft.type === t;
                    return (
                      <TouchableOpacity
                        key={t}
                        style={[
                          styles.typeSegmentBtn,
                          active &&
                            (t === 'expense'
                              ? styles.typeSegmentExpenseActive
                              : styles.typeSegmentIncomeActive),
                        ]}
                        onPress={() => {
                          AppHaptics.selection();
                          updateEditingDraft({
                            type: t,
                            category: resolveCategory(draft.category, t),
                          });
                        }}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.typeSegmentText,
                            active && styles.typeSegmentTextActive,
                          ]}
                        >
                          {t === 'expense' ? 'Expense' : 'Income'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Amount-First Centered Hero */}
                <TouchableOpacity
                  style={styles.amountHeroTap}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setEditingAmountOpen(true);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={
                    privacyMode
                      ? 'Item amount, hidden in privacy mode'
                      : `Item amount, ${draft.amountStr || '0'} ${draftCurr}`
                  }
                >
                  <Text style={styles.amountHeroCurrency}>
                    {draftCurr === 'IDR' ? 'Rp' : '$'}
                  </Text>
                  <Text
                    style={[
                      styles.amountHeroValue,
                      !draft.amountStr && styles.amountHeroPlaceholder,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.62}
                  >
                    {privacyMode && draft.amountStr ? '••••••' : (draft.amountStr || '0')}
                  </Text>
                </TouchableOpacity>

                {/* Core Details Card (Compact) */}
                <View style={styles.formCard}>
                  <Text style={styles.fieldLabel}>Description</Text>
                  <StableTextInput
                    style={styles.textInput}
                    value={draft.merchantName}
                    onChangeText={(txt) => updateEditingDraft({ merchantName: txt })}
                    placeholder="e.g. MRT Jakarta, Morning Coffee"
                    placeholderTextColor={Palette.mutedSoft}
                    maxLength={80}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />

                  <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Account</Text>
                  <AnchoredDropdown
                    value={draft.walletId}
                    options={accountDropdownOptions}
                    placeholder="Select account"
                    accessibilityLabel="Select account"
                    compact
                    showSelectedRightText
                    onSelect={(nextWalletId) => {
                      const nextW = walletById.get(nextWalletId);
                      if (!nextW) return;
                      const prevCurr =
                        walletById.get(draft.walletId)?.currency || activeCurrency;
                      const nextAmountStr =
                        prevCurr !== nextW.currency && draft.amountStr
                          ? convertAmountInputForCurrency(
                              draft.amountStr,
                              prevCurr,
                              nextW.currency,
                              exchangeRate
                            )
                          : draft.amountStr;
                      updateEditingDraft({
                        walletId: nextW.id,
                        pocketId: '',
                        amountStr: nextAmountStr,
                      });
                    }}
                  />

                  {draftPockets.length > 0 ? (
                    <>
                      <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Pocket</Text>
                      <AnchoredDropdown
                        value={draft.pocketId}
                        options={pocketOptions}
                        placeholder="Main Balance"
                        accessibilityLabel="Select pocket"
                        compact
                        showSelectedRightText
                        onSelect={(nextPocketId) => {
                          updateEditingDraft({ pocketId: nextPocketId });
                        }}
                      />
                    </>
                  ) : null}

                  <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Category</Text>
                  <AnchoredDropdown
                    value={draft.category}
                    options={categoryOptions}
                    placeholder="Select category"
                    accessibilityLabel="Select category"
                    compact
                    onSelect={(nextCategory) => {
                      updateEditingDraft({ category: nextCategory });
                    }}
                  />
                </View>

                {/* Progressive Disclosure: Payment Method & Optional Note */}
                <View style={styles.optionalCard}>
                  <TouchableOpacity
                    style={styles.optionalToggleRow}
                    onPress={() => {
                      AppHaptics.selection();
                      triggerSmoothLayout();
                      setItemMoreOpen((prev) => !prev);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: itemMoreOpen }}
                  >
                    <View style={styles.optionalLeft}>
                      <Text style={styles.optionalTitle}>More Details</Text>
                      <Text style={styles.optionalHint} numberOfLines={1}>
                        {[
                          draft.paymentMethod || 'QRIS',
                          draft.notes.trim() ? 'Note added' : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                    <AnimatedChevron open={itemMoreOpen} size={15} color={Palette.muted} />
                  </TouchableOpacity>

                  {itemMoreOpen ? (
                    <AnimatedDisclosure>
                      <View style={styles.optionalBody}>
                        <Text style={styles.fieldLabel}>Payment Method</Text>
                        <AnchoredDropdown
                          value={draft.paymentMethod}
                          options={paymentDropdownOptions}
                          placeholder="Select method"
                          accessibilityLabel="Select payment method"
                          compact
                          onSelect={(nextMethod) => {
                            updateEditingDraft({ paymentMethod: nextMethod });
                          }}
                        />

                        <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Note (Optional)</Text>
                        <StableTextInput
                          style={styles.textInput}
                          value={draft.notes}
                          onChangeText={(txt) => updateEditingDraft({ notes: txt })}
                          placeholder="Add a short note"
                          placeholderTextColor={Palette.mutedSoft}
                          maxLength={120}
                          returnKeyType="done"
                          onSubmitEditing={Keyboard.dismiss}
                        />
                      </View>
                    </AnimatedDisclosure>
                  ) : null}
                </View>

                {!editingItemIsNew && items.length > 1 ? (
                  <TouchableOpacity
                    style={styles.deleteInlineRow}
                    onPress={handleRemoveEditingItem}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Remove item from routine"
                  >
                    <Trash2 size={15} color={Palette.error} />
                    <Text style={styles.deleteInlineText}>Remove Item</Text>
                  </TouchableOpacity>
                ) : null}
              </KeyboardSafeContainer>

              {!isKeyboardVisible ? (
                <View
                  style={[
                    styles.stickyFooter,
                    { paddingBottom: Math.max(insets.bottom, 16) },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={handleCommitItemDraft}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={editingItemIsNew ? 'Add item to routine' : 'Save item changes'}
                  >
                    <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
                    <Text style={styles.saveBtnText}>
                      {editingItemIsNew ? 'Add Item' : 'Save Item'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </>
          );
        })() : null}
      </BottomSheetModal>

      {/* Calculator Amount Input Modal */}
      <AmountInputModal
        visible={editingAmountOpen && Boolean(editingItemDraft)}
        title={activeDraftForSheets?.merchantName.trim() || 'Routine Item Amount'}
        subtitle={`Amount (${activeAmountCurrency})`}
        initialAmount={activeDraftForSheets?.amountStr || ''}
        privacyMode={privacyMode}
        currency={activeAmountCurrency}
        onConfirm={(formattedStr) => {
          updateEditingDraft({ amountStr: formattedStr });
          setEditingAmountOpen(false);
        }}
        onClose={() => setEditingAmountOpen(false)}
      />

      <CustomAlertModal
        visible={alertConfig.visible}
        alertId={alertConfig.id}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        type={alertConfig.type}
        onClose={hideAlert}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },

  /* ── Frameless Identity Section ────────────────────────────────────── */
  identityBlock: {
    marginBottom: 14,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  iconTriggerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.tintExpense,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconTriggerBtnIncome: {
    backgroundColor: Palette.tintIncome,
  },
  iconTriggerBtnOpen: {
    borderColor: Palette.primary,
  },
  nameInputCol: {
    flex: 1,
    minWidth: 0,
  },
  nameInput: {
    ...Typography.body,
    fontSize: 16.5,
    fontWeight: '500',
    color: Palette.ink,
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  iconPickerDrawer: {
    marginTop: 12,
    padding: 12,
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  iconTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 10,
  },
  iconTabText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  iconTabTextActive: {
    color: Palette.primary,
    fontWeight: '500',
  },
  iconTabTextIncome: {
    color: Palette.success,
    fontWeight: '500',
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  iconCell: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCellActive: {
    backgroundColor: Palette.primary,
  },
  iconCellIncomeActive: {
    backgroundColor: Palette.success,
  },

  /* ── Subtle Template Strip ─────────────────────────────────────────── */
  templateScroll: {
    marginBottom: 16,
  },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  templateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  templateChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.bodyStrong,
  },

  /* ── Open Editorial Items List ─────────────────────────────────────── */
  sectionBlock: {
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitle: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.muted,
  },
  headerActionLink: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.primary,
  },
  emptyEditorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    minHeight: 54,
  },
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    minHeight: 54,
  },
  itemCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    flexShrink: 0,
  },
  itemCenter: {
    flex: 1,
    minWidth: 0,
    paddingRight: 10,
  },
  itemTitle: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    color: Palette.ink,
  },
  itemSub: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.muted,
    marginTop: 1,
  },
  itemRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: '45%',
  },
  itemAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  duplicateIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 45,
  },

  /* ── Item Editor Amount Hero & Compact Form Card ───────────────────── */
  typeSegmentRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 11,
    padding: 3,
    marginBottom: 8,
  },
  typeSegmentBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeSegmentExpenseActive: {
    backgroundColor: Palette.white,
  },
  typeSegmentIncomeActive: {
    backgroundColor: Palette.white,
  },
  typeSegmentText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  typeSegmentTextActive: {
    color: Palette.ink,
    fontWeight: '500',
  },
  amountHeroTap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    marginBottom: 10,
  },
  amountHeroCurrency: {
    ...Typography.body,
    fontSize: 18,
    fontWeight: '500',
    color: Palette.muted,
  },
  amountHeroValue: {
    ...Typography.display,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  amountHeroPlaceholder: {
    color: Palette.mutedSoft,
  },
  formCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 14,
    marginBottom: 12,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
    marginBottom: 5,
  },
  textInput: {
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9.5,
    ...Typography.body,
    fontSize: 14,
    fontWeight: '400',
    color: Palette.ink,
  },
  optionalCard: {
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  optionalToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 10,
  },
  optionalLeft: {
    flex: 1,
    minWidth: 0,
  },
  optionalTitle: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '500',
    color: Palette.ink,
  },
  optionalHint: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
    marginTop: 1,
  },
  optionalBody: {
    paddingBottom: 14,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },

  /* ── Borderless Delete Action ──────────────────────────────────────── */
  deleteInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    marginTop: 2,
  },
  deleteInlineText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.error,
  },

  /* ── Sticky Footer ─────────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  footerSummaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  footerSummaryLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  footerSummaryValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 13,
    minHeight: 46,
    paddingVertical: 12,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.white,
  },
});
