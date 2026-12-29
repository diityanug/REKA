import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronRight } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { Wallet, CurrencyType } from '../../types';
import { POCKET_PRESETS } from '../../constants/presets';
import {
  formatCurrency,
  formatCurrencyNumberForInput,
  parseAmount,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import {
  CategoryIcon,
  AVAILABLE_ICONS,
  POCKET_ICON_GROUPS,
  IconCategoryGroup,
  getIconDisplayName,
} from '../CategoryIcon';
import { BottomSheetModal } from '../BottomSheetModal';
import { AnimatedDisclosure, AnimatedChevron } from '../MotionPrimitives';
import { AmountInputModal } from './AmountInputModal';

export type PocketIconCategory = IconCategoryGroup;

export const POCKET_ICON_CATEGORIES: PocketIconCategory[] = POCKET_ICON_GROUPS;

const getCategoryForIcon = (iconName: string): string => {
  const found = POCKET_ICON_CATEGORIES.find((grp) => grp.icons.includes(iconName));
  return found ? found.name : 'General';
};

interface NewPocketModalProps {
  visible: boolean;
  wallets: Wallet[];
  selectedWalletId: string;
  name: string;
  balance: string;
  target: string;
  icon: string;
  availableAmount: number;
  currency: CurrencyType;
  privacyMode?: boolean;
  onSelectWallet?: (id: string) => void;
  onChangeName: (text: string) => void;
  onChangeBalance: (text: string) => void;
  onChangeTarget: (text: string) => void;
  onChangeIcon: (icon: string) => void;
  onCreate: () => void | Promise<void>;
  onClose: () => void;
}

export const NewPocketModal: React.FC<NewPocketModalProps> = ({
  visible,
  wallets,
  selectedWalletId,
  name,
  balance,
  target,
  icon,
  availableAmount,
  currency,
  privacyMode = false,
  onSelectWallet: _onSelectWallet,
  onChangeName,
  onChangeBalance,
  onChangeTarget,
  onChangeIcon,
  onCreate,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const { width: screenWidth } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState<number>(() => Math.max(screenWidth - 40 - 32 - 20, 240));
  const [amountModalType, setAmountModalType] = useState<'balance' | 'target' | null>(null);
  const activeModalType = useLastDefined(amountModalType);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>('all');
  const [iconPickerOpen, setIconPickerOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  useSyncOnChange([visible], () => {
    setAmountModalType(null);
    setSelectedGroupKey('all');
    setIconPickerOpen(false);
    setSaving(false);
  });

  const selectedWallet = wallets.find((w) => w.id === selectedWalletId);
  const selectedWalletName =
    selectedWallet?.name?.trim() ||
    (selectedWallet?.type ? `${selectedWallet.type} Account` : 'Selected Account');
  const effectiveAvailableAmount =
    useLastDefined(!saving && visible ? availableAmount : null) ?? availableAmount;

  const displayedIcons = useMemo(() => {
    if (selectedGroupKey === 'all') {
      return AVAILABLE_ICONS;
    }
    const group = POCKET_ICON_CATEGORIES.find((g) => g.key === selectedGroupKey);
    return group ? group.icons : AVAILABLE_ICONS;
  }, [selectedGroupKey]);

  const iconRows = useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < displayedIcons.length; i += 6) {
      rows.push(displayedIcons.slice(i, i + 6));
    }
    return rows;
  }, [displayedIcons]);

  const cellWidth = useMemo(() => {
    const baseW = Math.max(gridWidth, 240);
    return Math.max(Math.floor((baseW - 5 * 8) / 6), 34);
  }, [gridWidth]);

  // Warn before submit; the hook still validates on its own (use USD epsilon for IEEE-754 drift).
  const allocatedValue = parseAmount(balance, currency);
  const availableEps = currency === 'USD' ? 0.001 : 0;
  const exceedsAvailable =
    !!balance && !isNaN(allocatedValue) && allocatedValue > effectiveAvailableAmount + availableEps;

  const handleQuickPercent = (pct: number) => {
    if (effectiveAvailableAmount <= 0) {
      AppHaptics.error();
      return;
    }
    const targetVal =
      pct >= 1
        ? effectiveAvailableAmount
        : roundCurrencyAmount(effectiveAvailableAmount * pct, currency);
    if (targetVal <= 0) {
      AppHaptics.error();
      return;
    }
    AppHaptics.selection();
    onChangeBalance(formatCurrencyNumberForInput(targetVal, currency));
  };

  const canSubmit =
    !saving &&
    !!name.trim() &&
    !!icon.trim() &&
    !!selectedWalletId &&
    !exceedsAvailable;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await onCreate();
    } finally {
      setSaving(false);
    }
  };

  const parsedTarget = target ? parseAmount(target, currency) : 0;
  const hasTarget = Number.isFinite(parsedTarget) && parsedTarget > 0;

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader
        title="New Pocket"
        subtitle={`Inside ${selectedWalletName}`}
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        extraBottomSpace={24}
      >
        {/* 1. Centered Frameless Starting Allocation Hero (1:1 Transfer & AdjustPocket Style) */}
        <View style={styles.amountHeroStage}>
          <Pressable
            style={({ pressed }) => [
              styles.heroIconAvatar,
              pressed && styles.heroIconAvatarPressed,
            ]}
            onPress={() => {
              AppHaptics.selection();
              Keyboard.dismiss();
              setIconPickerOpen((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Pocket icon ${getIconDisplayName(icon)}. Tap to change icon`}
          >
            <CategoryIcon name={icon} size={24} color={Palette.primary} />
          </Pressable>

          <Text style={styles.amountHeroEyebrow}>STARTING ALLOCATION</Text>

          <TouchableOpacity
            style={styles.amountHeroTrigger}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountModalType('balance');
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              privacyMode
                ? 'Allocated balance, hidden in privacy mode'
                : `Allocated balance, ${balance || '0'} ${currency}`
            }
          >
            <Text style={styles.amountHeroCurrency}>
              {currency === 'IDR' ? 'Rp' : '$'}
            </Text>
            <Text
              style={[
                styles.amountHeroValue,
                !balance && styles.amountHeroPlaceholder,
                exceedsAvailable && styles.amountHeroError,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
            >
              {!balance
                ? currency === 'IDR'
                  ? '0'
                  : '0.00'
                : privacyMode
                  ? '••••••'
                  : balance}
            </Text>
          </TouchableOpacity>

          <Text
            style={[
              styles.availableHintText,
              exceedsAvailable && styles.availableHintError,
            ]}
            numberOfLines={1}
          >
            {exceedsAvailable
              ? `Exceeds available (${formatCurrency(effectiveAvailableAmount, currency, privacyMode)})`
              : `Available in ${selectedWalletName} · ${formatCurrency(effectiveAvailableAmount, currency, privacyMode)}`}
          </Text>

          {/* Minimal Inline Quick-Percentage Links (25% | 50% | All) */}
          <View style={styles.quickPercentRow}>
            {(
              [
                { pct: 0.25, label: '25%', a11y: 'Allocate 25 percent of available balance' },
                { pct: 0.5, label: '50%', a11y: 'Allocate 50 percent of available balance' },
                { pct: 1.0, label: 'All', a11y: 'Allocate all available balance' },
              ] as const
            ).map((item, idx) => (
              <React.Fragment key={item.label}>
                {idx > 0 ? (
                  <Text style={styles.quickPercentSep} accessibilityElementsHidden>
                    |
                  </Text>
                ) : null}
                <TouchableOpacity
                  style={[
                    styles.quickPercentLink,
                    effectiveAvailableAmount <= 0 && styles.quickPercentDimmed,
                  ]}
                  onPress={() => handleQuickPercent(item.pct)}
                  disabled={effectiveAvailableAmount <= 0}
                  activeOpacity={0.65}
                  hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={item.a11y}
                  accessibilityState={{ disabled: effectiveAvailableAmount <= 0 }}
                >
                  <Text style={styles.quickPercentText}>{item.label}</Text>
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* 2. Unified Warm-White Pocket Details Card (Grouped Form) */}
        <View style={styles.detailsCard}>
          <Text style={styles.fieldLabel}>
            Pocket Name <Text style={styles.requiredStar}>*</Text>
          </Text>
          <StableTextInput
            style={styles.textInput}
            placeholder="e.g. Emergency Fund, Trip, Tax"
            placeholderTextColor={Palette.mutedSoft}
            value={name}
            onChangeText={onChangeName}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
            maxLength={30}
          />

          {/* Compact Single-Line Horizontal Presets Strip */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipsRow}
          >
            {POCKET_PRESETS.map((preset) => {
              const selected = name === preset;
              return (
                <Pressable
                  key={preset}
                  style={({ pressed }) => [
                    styles.presetChip,
                    selected && styles.presetChipActive,
                    pressed && !selected && styles.presetChipPressed,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    onChangeName(preset);
                  }}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Pocket preset ${preset}`}
                  accessibilityState={{ selected }}
                >
                  <Text
                    style={[
                      styles.presetChipText,
                      selected && styles.presetChipTextActive,
                    ]}
                  >
                    {preset}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.cardDivider} />

          {/* Clean Target Goal Row (Zero clunky gray Rp box) */}
          <Pressable
            style={({ pressed }) => [
              styles.inlineActionRow,
              pressed && styles.inlineActionRowPressed,
            ]}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountModalType('target');
            }}
            accessibilityRole="button"
            accessibilityLabel={
              privacyMode
                ? 'Target goal, hidden in privacy mode'
                : `Target goal, ${hasTarget ? formatCurrency(parsedTarget, currency, false) : 'none'}`
            }
          >
            <View style={styles.inlineActionLeft}>
              <Text style={styles.inlineActionTitle}>Target Goal</Text>
              <Text style={styles.inlineActionSub}>Optional savings milestone</Text>
            </View>
            <View style={styles.inlineActionRight}>
              <Text
                style={[
                  styles.inlineActionValue,
                  !hasTarget && styles.inlineActionValueMuted,
                ]}
                numberOfLines={1}
              >
                {hasTarget
                  ? formatCurrency(parsedTarget, currency, privacyMode)
                  : 'None'}
              </Text>
              <ChevronRight size={16} color={Palette.mutedSoft} />
            </View>
          </Pressable>
        </View>

        {/* 3. Progressive Disclosure Card: Pocket Icon Picker */}
        <View style={styles.disclosureCard}>
          <Pressable
            style={({ pressed }) => [
              styles.disclosureRow,
              pressed && styles.disclosureRowPressed,
            ]}
            onPress={() => {
              AppHaptics.selection();
              Keyboard.dismiss();
              setIconPickerOpen((prev) => !prev);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Pocket icon, ${getIconDisplayName(icon)}`}
            accessibilityState={{ expanded: iconPickerOpen }}
          >
            <View style={styles.disclosureLeft}>
              <View style={styles.disclosureIconBadge}>
                <CategoryIcon name={icon} size={18} color={Palette.primary} />
              </View>
              <View style={styles.disclosureTextCol}>
                <Text style={styles.disclosureTitle}>Pocket Icon</Text>
                <Text style={styles.disclosureSubtitle} numberOfLines={1}>
                  {getIconDisplayName(icon)} · {getCategoryForIcon(icon)}
                </Text>
              </View>
            </View>
            <AnimatedChevron open={iconPickerOpen} size={18} color={Palette.muted} />
          </Pressable>

          {iconPickerOpen ? (
            <AnimatedDisclosure>
              <View style={styles.disclosureBody}>
                {/* Flat Tonal Category Filter Chips */}
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  style={styles.categoryChipsScroll}
                  contentContainerStyle={styles.categoryChipsContent}
                >
                  <Pressable
                    style={[
                      styles.categoryFilterChip,
                      selectedGroupKey === 'all' && styles.categoryFilterChipActive,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      setSelectedGroupKey('all');
                    }}
                  >
                    <Text
                      style={[
                        styles.categoryFilterChipText,
                        selectedGroupKey === 'all' && styles.categoryFilterChipTextActive,
                      ]}
                    >
                      All ({AVAILABLE_ICONS.length})
                    </Text>
                  </Pressable>

                  {POCKET_ICON_CATEGORIES.map((cat) => {
                    const isCatActive = selectedGroupKey === cat.key;
                    return (
                      <Pressable
                        key={cat.key}
                        style={[
                          styles.categoryFilterChip,
                          isCatActive && styles.categoryFilterChipActive,
                        ]}
                        onPress={() => {
                          AppHaptics.selection();
                          setSelectedGroupKey(cat.key);
                        }}
                      >
                        <Text
                          style={[
                            styles.categoryFilterChipText,
                            isCatActive && styles.categoryFilterChipTextActive,
                          ]}
                        >
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {/* Clipped Fixed-Height 6-Column Icon Grid */}
                <View
                  style={styles.iconScrollBox}
                  onLayout={(e) => {
                    const w = Math.round(e.nativeEvent.layout.width - 16);
                    if (w > 0 && Math.abs(w - gridWidth) > 1) {
                      setGridWidth(w);
                    }
                  }}
                >
                  <ScrollView
                    style={styles.iconScrollView}
                    contentContainerStyle={styles.iconGridContent}
                    nestedScrollEnabled={true}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                  >
                    {iconRows.map((row, rowIndex) => (
                      <View key={`row-${rowIndex}`} style={styles.iconRow}>
                        {row.map((ic) => {
                          const active = icon === ic;
                          return (
                            <Pressable
                              key={ic}
                              style={({ pressed }) => [
                                styles.iconCell,
                                { width: cellWidth, height: cellWidth },
                                active && styles.iconCellActive,
                                pressed && !active && styles.iconCellPressed,
                              ]}
                              onPress={() => {
                                AppHaptics.selection();
                                onChangeIcon(ic);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`${getIconDisplayName(ic)}, ${getCategoryForIcon(ic)}`}
                              accessibilityState={{ selected: active }}
                            >
                              <CategoryIcon
                                name={ic}
                                size={Math.min(20, Math.floor(cellWidth * 0.46))}
                                color={active ? Palette.white : Palette.ink}
                              />
                            </Pressable>
                          );
                        })}
                        {row.length < 6 &&
                          Array.from({ length: 6 - row.length }).map((_, i) => (
                            <View
                              key={`placeholder-${i}`}
                              style={{ width: cellWidth, height: cellWidth }}
                            />
                          ))}
                      </View>
                    ))}
                  </ScrollView>
                </View>
              </View>
            </AnimatedDisclosure>
          ) : null}
        </View>
      </KeyboardSafeContainer>

      {!isKeyboardVisible && (
        <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <TouchableOpacity
            style={[styles.confirmBtn, !canSubmit && styles.confirmBtnDisabled]}
            onPress={submit}
            disabled={!canSubmit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Create pocket"
            accessibilityState={{ disabled: !canSubmit, busy: saving }}
          >
            {saving ? (
              <>
                <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
                <Text style={styles.confirmBtnText}>Saving...</Text>
              </>
            ) : (
              <Text
                style={[
                  styles.confirmBtnText,
                  !canSubmit && styles.confirmBtnTextDisabled,
                ]}
              >
                Create Pocket
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      <AmountInputModal
        visible={!!amountModalType}
        title={activeModalType === 'balance' ? 'Starting Allocation' : 'Target Goal'}
        subtitle={
          activeModalType === 'balance'
            ? `From ${selectedWalletName} Main`
            : 'Enter 0 for no target'
        }
        initialAmount={activeModalType === 'balance' ? balance : target}
        privacyMode={privacyMode}
        currency={currency}
        allowZero
        validateAmount={
          activeModalType === 'balance'
            ? (num) => {
                if (num > effectiveAvailableAmount + availableEps) {
                  return {
                    blocked: true,
                    message: `Exceeds available (${formatCurrency(effectiveAvailableAmount, currency, privacyMode)})`,
                  };
                }
                return null;
              }
            : undefined
        }
        renderLiveMeta={
          activeModalType === 'balance'
            ? () => (
                <Text style={styles.calcAvailHint} numberOfLines={1}>
                  Available {formatCurrency(effectiveAvailableAmount, currency, privacyMode)}
                </Text>
              )
            : undefined
        }
        onConfirm={(formatted) => {
          if (amountModalType === 'balance') {
            onChangeBalance(formatted);
          } else if (amountModalType === 'target') {
            onChangeTarget(formatted);
          }
          setAmountModalType(null);
        }}
        onClose={() => setAmountModalType(null)}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetCanvas: {
    backgroundColor: Palette.canvas,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 24,
  },

  /* ── 1. Centered Hero Allocation Stage ───────────────────────────────── */
  amountHeroStage: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 20,
  },
  heroIconAvatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  heroIconAvatarPressed: {
    backgroundColor: '#F3DDD4',
  },
  amountHeroEyebrow: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    letterSpacing: 0.9,
    marginBottom: 6,
  },
  amountHeroTrigger: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  amountHeroCurrency: {
    ...Typography.mono,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  amountHeroValue: {
    ...Typography.display,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 1,
  },
  amountHeroPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '600',
  },
  amountHeroError: {
    color: Palette.error,
  },
  availableHintText: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 6,
    textAlign: 'center',
  },
  availableHintError: {
    color: Palette.error,
    fontWeight: '600',
  },
  quickPercentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 12,
  },
  quickPercentLink: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  quickPercentDimmed: {
    opacity: 0.4,
  },
  quickPercentText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },
  quickPercentSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },

  /* ── 2. Unified Warm-White Pocket Details Card ───────────────────────── */
  detailsCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 14,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 6,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  textInput: {
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    ...Typography.body,
    fontSize: 14.5,
    color: Palette.ink,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 2,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
  },
  presetChipPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  presetChipActive: {
    backgroundColor: Palette.ink,
  },
  presetChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.bodyStrong,
  },
  presetChipTextActive: {
    color: Palette.white,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 14,
  },
  inlineActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    marginHorizontal: -4,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  inlineActionRowPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.035)',
  },
  inlineActionLeft: {
    flex: 1,
    marginRight: 12,
  },
  inlineActionTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    lineHeight: 18,
  },
  inlineActionSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  inlineActionRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '52%',
  },
  inlineActionValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  inlineActionValueMuted: {
    color: Palette.mutedSoft,
    fontWeight: '500',
  },

  /* ── 3. Progressive Disclosure Card: Pocket Icon Picker ──────────────── */
  disclosureCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
    marginBottom: 14,
  },
  disclosureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  disclosureRowPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.035)',
  },
  disclosureLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 10,
  },
  disclosureIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclosureTextCol: {
    flex: 1,
  },
  disclosureTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    lineHeight: 18,
  },
  disclosureSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 1,
  },
  disclosureBody: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  categoryChipsScroll: {
    marginBottom: 10,
  },
  categoryChipsContent: {
    gap: 6,
  },
  categoryFilterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
  },
  categoryFilterChipActive: {
    backgroundColor: Palette.ink,
  },
  categoryFilterChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.body,
  },
  categoryFilterChipTextActive: {
    color: Palette.white,
  },
  iconScrollBox: {
    height: 210,
    backgroundColor: Palette.canvas,
    borderRadius: 14,
    padding: 8,
    overflow: 'hidden',
  },
  iconScrollView: {
    flex: 1,
  },
  iconGridContent: {
    paddingBottom: 4,
  },
  iconRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  iconCell: {
    borderRadius: 11,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCellPressed: {
    backgroundColor: Palette.surfaceSoft,
  },
  iconCellActive: {
    backgroundColor: Palette.primary,
  },
  calcAvailHint: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },

  /* ── 4. Sticky Bottom Footer ─────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  confirmBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: Palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  confirmBtnTextDisabled: {
    color: Palette.muted,
  },
});
