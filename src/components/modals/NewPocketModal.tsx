import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { Wallet, CurrencyType } from '../../types';
import { POCKET_PRESETS } from '../../constants/presets';
import { formatCurrency, parseAmount } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { CategoryIcon, AVAILABLE_ICONS, getIconDisplayName } from '../CategoryIcon';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';

export interface PocketIconCategory {
  key: string;
  name: string;
  icons: string[];
}

export const POCKET_ICON_CATEGORIES: PocketIconCategory[] = [
  {
    key: 'savings',
    name: 'Savings & Goals',
    icons: [
      'mci:safe-square-outline',
      'PiggyBank',
      'mci:gold',
      'mci:bullseye-arrow',
      'mci:sack-percent',
      'mci:sprout-outline',
      'mci:chart-areaspline',
      'mci:treasure-chest-outline',
      'mci:diamond-stone',
      'mci:rocket-launch-outline',
      'mci:shield-star-outline',
      'mci:wallet-plus-outline',
      'mci:cash-multiple',
      'mci:bitcoin',
      'Landmark',
      'TrendingUp',
      'DollarSign',
      'CircleDollarSign',
      'Coins',
      'HandCoins',
      'Wallet',
      'Award',
      'CreditCard',
      'Banknote',
      'Percent',
      'Receipt',
    ],
  },
  {
    key: 'kpr',
    name: 'KPR & Property',
    icons: [
      'mci:home-percent-outline',
      'mci:home-city-outline',
      'mci:home-heart',
      'mci:home-lock',
      'mci:key-chain-variant',
      'mci:file-sign',
      'mci:handshake-outline',
      'mci:scale-balance',
      'mci:office-building-outline',
      'Home',
      'Key',
      'Building2',
      'Armchair',
      'BedDouble',
    ],
  },
  {
    key: 'personal',
    name: 'Personal & Care',
    icons: [
      'mci:account-heart-outline',
      'mci:account-circle-outline',
      'mci:face-woman-shimmer-outline',
      'mci:face-man-shimmer-outline',
      'mci:spa-outline',
      'mci:lotion-outline',
      'mci:hair-dryer-outline',
      'mci:lipstick',
      'mci:hanger',
      'mci:shoe-sneaker',
      'mci:sunglasses',
      'mci:meditation',
      'mci:ring',
      'User',
      'SmilePlus',
      'Scissors',
      'Sparkles',
    ],
  },
  {
    key: 'bills',
    name: 'Bills & Living',
    icons: [
      'Home',
      'Zap',
      'Droplet',
      'Flame',
      'Lightbulb',
      'Wifi',
      'Tv',
      'Smartphone',
      'Trash2',
      'Armchair',
      'Bed',
      'BedDouble',
    ],
  },
  {
    key: 'safety',
    name: 'Safety & Health',
    icons: [
      'mci:shield-star-outline',
      'ShieldCheck',
      'Shield',
      'Lock',
      'Key',
      'Umbrella',
      'HeartPulse',
      'Stethoscope',
      'Pill',
      'Activity',
      'Syringe',
    ],
  },
  {
    key: 'travel',
    name: 'Travel & Transport',
    icons: [
      'Plane',
      'mci:beach',
      'mci:tent',
      'Luggage',
      'Hotel',
      'Car',
      'mci:motorbike',
      'mci:scooter',
      'mci:train',
      'mci:ferry',
      'mci:car-wrench',
      'Fuel',
      'CircleParking',
      'Bus',
      'Bike',
      'Compass',
      'MapPin',
    ],
  },
  {
    key: 'shopping',
    name: 'Shopping & Goods',
    icons: [
      'ShoppingBag',
      'ShoppingCart',
      'Tag',
      'Shirt',
      'Watch',
      'mci:hanger',
      'mci:shoe-sneaker',
      'mci:sunglasses',
      'Sparkles',
      'Package',
      'Glasses',
      'Scissors',
    ],
  },
  {
    key: 'food',
    name: 'Food & Drinks',
    icons: [
      'Utensils',
      'Coffee',
      'Pizza',
      'Sandwich',
      'Cake',
      'Soup',
      'Apple',
      'Beer',
      'Wine',
    ],
  },
  {
    key: 'work',
    name: 'Work & Education',
    icons: [
      'Briefcase',
      'GraduationCap',
      'Laptop',
      'Monitor',
      'Book',
      'BookOpen',
      'PenTool',
      'Newspaper',
      'Calendar',
      'Clock',
    ],
  },
  {
    key: 'leisure',
    name: 'Entertainment & Fun',
    icons: [
      'Film',
      'Gamepad2',
      'Camera',
      'Palette',
      'Ticket',
      'Music2',
      'Headphones',
      'Mic',
      'PartyPopper',
      'Gift',
      'Dumbbell',
      'Trophy',
    ],
  },
  {
    key: 'family',
    name: 'Family & Charity',
    icons: [
      'mci:human-male-female-child',
      'mci:hand-heart-outline',
      'mci:mosque-outline',
      'mci:charity',
      'mci:baby-carriage',
      'mci:ring',
      'Users',
      'User',
      'Baby',
      'Heart',
      'HeartHandshake',
      'SmilePlus',
      'PawPrint',
      'mci:dog',
      'mci:cat',
      'Footprints',
    ],
  },
];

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
  const [gridWidth, setGridWidth] = useState<number>(() => Math.max(screenWidth - 40 - 20, 260));
  const [amountModalType, setAmountModalType] = useState<'balance' | 'target' | null>(null);
  const activeModalType = useLastDefined(amountModalType);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>('all');
  const [saving, setSaving] = useState<boolean>(false);
  const selectedWallet = wallets.find((w) => w.id === selectedWalletId);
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
    const baseW = Math.max(gridWidth, 260);
    return Math.max(Math.floor((baseW - 5 * 8) / 6), 36);
  }, [gridWidth]);

  // Warn before submit; the hook still validates on its own (use USD epsilon for IEEE-754 drift).
  const allocatedValue = parseAmount(balance, currency);
  const availableEps = currency === 'USD' ? 0.001 : 0;
  const exceedsAvailable =
    !!balance && !isNaN(allocatedValue) && allocatedValue > effectiveAvailableAmount + availableEps;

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

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
    >
      <ModalHeader
        title="New Pocket"
        subtitle={
          selectedWallet
            ? `Inside ${selectedWallet.name?.trim() || (selectedWallet.type ? `${selectedWallet.type} Account` : 'Account')}`
            : 'Allocate funds for specific goals'
        }
        onClose={onClose}
        leadingIcon="close"
      />

          <KeyboardSafeContainer extraBottomSpace={16}>
              <Text style={styles.inputLabel}>
                Account
              </Text>
              <View style={styles.targetAccountCard}>
                <View style={styles.targetAccountLeft}>
                  <View
                    style={[
                      styles.targetAccountColorDot,
                      { backgroundColor: selectedWallet?.color || Palette.primary },
                    ]}
                  />
                  <Text style={styles.targetAccountName} numberOfLines={1}>
                    {selectedWallet?.name?.trim() || (selectedWallet?.type ? `${selectedWallet.type} Account` : 'Selected Account')}
                  </Text>
                </View>
                <View style={styles.targetAccountBadge}>
                  <Text style={styles.targetAccountBadgeText}>
                    {selectedWallet?.currency || currency}
                  </Text>
                </View>
              </View>

              <Text style={[styles.inputLabel, { marginTop: 14 }]}>
                Pocket Name <Text style={styles.requiredStar}>*</Text>
              </Text>
              <StableTextInput
                style={styles.textInputBox}
                placeholder="e.g. Emergency Fund, Trip"
                placeholderTextColor={Palette.mutedSoft}
                value={name}
                onChangeText={onChangeName}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                maxLength={30}
              />

              <View style={styles.chipsRow}>
                {POCKET_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={[
                      styles.presetChip,
                      name === preset && styles.presetChipActive,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      onChangeName(preset);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Pocket preset ${preset}`}
                    accessibilityState={{ selected: name === preset }}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        name === preset && styles.presetChipTextActive,
                      ]}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.inputLabel, { marginTop: 14 }]}>
                Allocated Balance
              </Text>
              <TouchableOpacity
                style={styles.amountPickerBox}
                onPress={() => {
                  AppHaptics.light();
                  Keyboard.dismiss();
                  setAmountModalType('balance');
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={
                  privacyMode
                    ? `Allocated balance, hidden in privacy mode`
                    : `Allocated balance, ${balance || '0'} ${currency}`
                }
              >
                <View style={styles.amountPrefixTag}>
                  <Text style={styles.amountPrefixTagText}>
                    {currency === 'IDR' ? 'Rp' : '$'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.amountPickerValue,
                    !balance && styles.amountPickerPlaceholder,
                  ]}
                  numberOfLines={1}
                >
                  {!balance
                    ? currency === 'IDR'
                      ? '0'
                      : '0.00'
                    : privacyMode
                      ? '••••'
                      : balance}
                </Text>
              </TouchableOpacity>

              {/* The legal allocation ceiling, shown before submit */}
              <Text style={styles.availableHint}>
                Available to allocate: {formatCurrency(effectiveAvailableAmount, currency, privacyMode)}
              </Text>
              <View style={styles.inlineErrorSlot}>
                {exceedsAvailable ? (
                  <Text style={styles.inlineError} numberOfLines={1}>
                    More than the available unallocated funds.
                  </Text>
                ) : null}
              </View>

              <Text style={[styles.inputLabel, { marginTop: 6 }]}>
                Target Goal
              </Text>
              <TouchableOpacity
                style={styles.amountPickerBox}
                onPress={() => {
                  AppHaptics.light();
                  Keyboard.dismiss();
                  setAmountModalType('target');
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={
                  privacyMode
                    ? 'Target goal, hidden in privacy mode'
                    : `Target goal, ${target || 'none'} ${currency}`
                }
              >
                <View style={styles.amountPrefixTag}>
                  <Text style={styles.amountPrefixTagText}>
                    {currency === 'IDR' ? 'Rp' : '$'}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.amountPickerValue,
                    !target && styles.amountPickerPlaceholder,
                  ]}
                  numberOfLines={1}
                >
                  {!target
                    ? currency === 'IDR'
                      ? '0 (no target)'
                      : '0.00 (no target)'
                    : privacyMode
                      ? '••••'
                      : target}
                </Text>
              </TouchableOpacity>

              <View style={styles.iconSectionHeader}>
                <Text style={styles.inputLabel}>
                  Pocket Icon <Text style={styles.requiredStar}>*</Text>
                </Text>
                <Text style={styles.iconCountTag}>
                  {displayedIcons.length} available
                </Text>
              </View>

              {/* Selected Icon Detail Card */}
              <View style={styles.selectedIconCard}>
                <View style={styles.selectedIconBadge}>
                  <CategoryIcon name={icon} size={22} color={Palette.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.selectedIconName}>{getIconDisplayName(icon)}</Text>
                  <Text style={styles.selectedIconCategory}>
                    Category: {getCategoryForIcon(icon)}
                  </Text>
                </View>
              </View>

              {/* Category Filter Chips */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.categoryChipsScroll}
                contentContainerStyle={styles.categoryChipsContent}
              >
                <TouchableOpacity
                  style={[
                    styles.categoryFilterChip,
                    selectedGroupKey === 'all' && styles.categoryFilterChipActive,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    setSelectedGroupKey('all');
                  }}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.categoryFilterChipText,
                      selectedGroupKey === 'all' && styles.categoryFilterChipTextActive,
                    ]}
                  >
                    All
                  </Text>
                </TouchableOpacity>

                {POCKET_ICON_CATEGORIES.map((cat) => {
                  const isCatActive = selectedGroupKey === cat.key;
                  return (
                    <TouchableOpacity
                      key={cat.key}
                      style={[
                        styles.categoryFilterChip,
                        isCatActive && styles.categoryFilterChipActive,
                      ]}
                      onPress={() => {
                        AppHaptics.selection();
                        setSelectedGroupKey(cat.key);
                      }}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.categoryFilterChipText,
                          isCatActive && styles.categoryFilterChipTextActive,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Icon Grid Box (6 Columns per Row, Filling Width) */}
              <View
                style={styles.iconScrollBox}
                onLayout={(e) => {
                  const w = Math.round(e.nativeEvent.layout.width - 20);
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
                          <TouchableOpacity
                            key={ic}
                            style={[
                              styles.iconCell,
                              { width: cellWidth, height: cellWidth },
                              active && styles.iconCellActive,
                            ]}
                            onPress={() => {
                              AppHaptics.selection();
                              onChangeIcon(ic);
                            }}
                            activeOpacity={0.7}
                            accessibilityRole="button"
                            accessibilityLabel={`${ic}, ${getCategoryForIcon(ic)}`}
                            accessibilityState={{ selected: active }}
                          >
                            <CategoryIcon
                              name={ic}
                              size={Math.min(22, Math.floor(cellWidth * 0.48))}
                              color={active ? Palette.white : Palette.ink}
                            />
                          </TouchableOpacity>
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
            </KeyboardSafeContainer>

            {!isKeyboardVisible && (
              <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
                <TouchableOpacity
                  style={[styles.confirmBtn, !canSubmit && { opacity: 0.5 }]}
                  onPress={submit}
                  disabled={!canSubmit}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Save pocket"
                  accessibilityState={{ disabled: !canSubmit, busy: saving }}
                >
                  {saving ? (
                    <>
                      <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
                      <Text style={styles.confirmBtnText}>Saving...</Text>
                    </>
                  ) : (
                    <>
                      <Plus size={18} color={Palette.white} style={{ marginRight: 8 }} />
                      <Text style={styles.confirmBtnText}>Save Pocket</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}

      <AmountInputModal
        visible={!!amountModalType}
        title={activeModalType === 'balance' ? 'Set Allocated Balance' : 'Set Target Goal'}
        subtitle={
          activeModalType === 'balance'
            ? `Allocated from ${selectedWallet?.name?.trim() || (selectedWallet?.type ? `${selectedWallet.type} Account` : 'Account')}`
            : 'Savings goal target'
        }
        initialAmount={activeModalType === 'balance' ? balance : target}
        currency={currency}
        allowZero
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
  inputLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 5,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  textInputBox: {
    ...Typography.body,
    fontSize: 14,
    backgroundColor: Palette.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    color: Palette.ink,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  presetChipActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  presetChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.ink,
  },
  presetChipTextActive: {
    color: Palette.white,
  },
  availableHint: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 6,
  },
  inlineErrorSlot: {
    height: 18,
    justifyContent: 'center',
    marginTop: 2,
  },
  inlineError: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.error,
  },
  targetAccountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  targetAccountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  targetAccountColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  targetAccountName: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
  },
  targetAccountBadge: {
    backgroundColor: Palette.white,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  targetAccountBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.muted,
  },
  iconSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 6,
  },
  iconCountTag: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
  },
  selectedIconCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
    gap: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  selectedIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIconName: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },
  selectedIconCategory: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 1,
  },
  categoryChipsScroll: {
    marginBottom: 10,
  },
  categoryChipsContent: {
    gap: 6,
  },
  categoryFilterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  categoryFilterChipActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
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
    height: 240,
    maxHeight: 280,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 10,
    marginBottom: 10,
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
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCellActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.white,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingVertical: 13,
    borderRadius: 14,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.white,
  },
  amountPickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  amountPrefixTag: {
    width: 44,
    backgroundColor: Palette.surfaceSoft,
    paddingVertical: 5,
    borderRadius: 8,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountPrefixTagText: {
    ...Typography.body,
    fontWeight: '700',
    color: Palette.ink,
    fontSize: 14,
  },
  amountPickerValue: {
    ...Typography.body,
    fontWeight: '600',
    color: Palette.ink,
    fontSize: 16,
    flex: 1,
  },
  amountPickerPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '400',
  },
});
