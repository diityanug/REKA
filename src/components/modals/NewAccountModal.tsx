import React, { useMemo, useState } from 'react';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  View,
  Text,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Building2,
  Banknote,
  CreditCard,
  TrendingUp,
  Smartphone,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { Palette, Typography } from '../../theme/tokens';
import { CurrencyType, AccountType } from '../../types';
import { ACCOUNT_PRESETS } from '../../constants/presets';
import { resolveCardSkin } from '../../constants/cardSkins';
import { AppHaptics } from '../../utils/haptics';
import { parseAmount } from '../../utils/formatters';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { BottomSheetModal } from '../BottomSheetModal';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import { AnimatedDisclosure, AnimatedChevron } from '../MotionPrimitives';
import { AmountInputModal } from './AmountInputModal';
import { WalletCardVisual } from '../WalletCardVisual';
import { CardSkinPickerStrip } from '../CardSkinPickerStrip';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';

interface NewAccountModalProps {
  visible: boolean;
  name: string;
  type: AccountType | string;
  currency: CurrencyType;
  balance: string;
  accountNumber: string;
  cardSkin?: string;
  privacyMode?: boolean;
  onChangeName: (text: string) => void;
  onChangeType: (type: AccountType) => void;
  onChangeBalance: (text: string) => void;
  onChangeAccountNumber: (text: string) => void;
  onChangeCardSkin?: (skinId: string) => void;
  onCreate: () => void | Promise<void>;
  onClose: () => void;
}

// A preset fills name and account type together so no stale value survives.
const PRESET_CONFIG: Record<string, { type: AccountType }> = {
  BCA: { type: 'Bank' },
  Mandiri: { type: 'Bank' },
  BNI: { type: 'Bank' },
  BRI: { type: 'Bank' },
  BSI: { type: 'Bank' },
  SeaBank: { type: 'Bank' },
  neobank: { type: 'Bank' },
  blu: { type: 'Bank' },
  'Bank Jago': { type: 'Bank' },
  Krom: { type: 'Bank' },
  Jenius: { type: 'Bank' },
  Superbank: { type: 'Bank' },
  'Bank Saqu': { type: 'Bank' },
  'Allo Bank': { type: 'Bank' },
  hibank: { type: 'Bank' },
  'LINE Bank': { type: 'Bank' },
  'Bank Aladin': { type: 'Bank' },
  'CIMB Niaga': { type: 'Bank' },
  OCBC: { type: 'Bank' },
  PermataBank: { type: 'Bank' },
  Danamon: { type: 'Bank' },
  BTN: { type: 'Bank' },
  Maybank: { type: 'Bank' },
  'Bank Mega': { type: 'Bank' },
  UOB: { type: 'Bank' },
  digibank: { type: 'Bank' },
  GoPay: { type: 'E-Wallet' },
  OVO: { type: 'E-Wallet' },
  DANA: { type: 'E-Wallet' },
  ShopeePay: { type: 'E-Wallet' },
  LinkAja: { type: 'E-Wallet' },
  AstraPay: { type: 'E-Wallet' },
  'i.saku': { type: 'E-Wallet' },
  MotionPay: { type: 'E-Wallet' },
  'BCA Flazz': { type: 'E-Money' },
  'Mandiri e-Money': { type: 'E-Money' },
  'BNI TapCash': { type: 'E-Money' },
  'BRI BRIZZI': { type: 'E-Money' },
  JakCard: { type: 'E-Money' },
  JakLingko: { type: 'E-Money' },
  KMT: { type: 'E-Money' },
  'Cash Wallet': { type: 'Cash' },
  'Pegadaian Emas': { type: 'Investment' },
  'Credit Card': { type: 'Credit Card' },
};

const ACCOUNT_TYPE_OPTIONS: {
  key: AccountType;
  label: string;
  subtitle: string;
  Icon: React.ComponentType<{ size?: number; color?: string }>;
}[] = [
  { key: 'Bank', label: 'Bank', subtitle: 'Savings & checking accounts', Icon: Building2 },
  { key: 'E-Wallet', label: 'E-Wallet', subtitle: 'GoPay, OVO, DANA, ShopeePay', Icon: Smartphone },
  { key: 'Cash', label: 'Cash', subtitle: 'Physical wallet & bills', Icon: Banknote },
  { key: 'E-Money', label: 'E-Money', subtitle: 'Flazz, e-Money, TapCash, BRIZZI', Icon: ContactlessCardIcon },
  { key: 'Credit Card', label: 'Credit Card', subtitle: 'Card spending & billing', Icon: CreditCard },
  { key: 'Investment', label: 'Investment', subtitle: 'Cash brokerage or RDN', Icon: TrendingUp },
];

function normalizeTypeKey(rawType: string): AccountType {
  const lower = String(rawType || '').trim().toLowerCase();
  if (lower === 'bank') return 'Bank';
  if (lower === 'cash') return 'Cash';
  if (lower === 'e-wallet' || lower === 'ewallet') return 'E-Wallet';
  if (lower === 'e-money' || lower === 'emoney') return 'E-Money';
  if (lower === 'credit card' || lower === 'creditcard') return 'Credit Card';
  if (lower === 'investment') return 'Investment';
  return 'Bank';
}

export const NewAccountModal: React.FC<NewAccountModalProps> = ({
  visible,
  name,
  type,
  currency,
  balance,
  accountNumber,
  cardSkin = '',
  privacyMode = false,
  onChangeName,
  onChangeType,
  onChangeBalance,
  onChangeAccountNumber,
  onChangeCardSkin,
  onCreate,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const [amountModalVisible, setAmountModalVisible] = useState(false);
  const [skinPickerOpen, setSkinPickerOpen] = useState(false);
  const [saving, setSaving] = useState<boolean>(false);

  useSyncOnChange([visible], () => {
    setAmountModalVisible(false);
    setSkinPickerOpen(false);
    setSaving(false);
  });

  const normalizedType = normalizeTypeKey(String(type));

  const orderedPresets = useMemo(() => {
    const selectedTypeLower = normalizedType.toLowerCase();
    return [...ACCOUNT_PRESETS].sort((a, b) => {
      const aMatch = PRESET_CONFIG[a]?.type.toLowerCase() === selectedTypeLower ? 0 : 1;
      const bMatch = PRESET_CONFIG[b]?.type.toLowerCase() === selectedTypeLower ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [normalizedType]);

  const typeDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return ACCOUNT_TYPE_OPTIONS.map(({ key, label, subtitle, Icon }) => ({
      value: key,
      label,
      subtitle,
      icon: <Icon size={15} color={Palette.primary} />,
      iconBg: Palette.tintExpense,
    }));
  }, []);

  const canSubmit = !saving && !!name.trim() && !!String(type).trim() && !!currency;
  const parsedPreviewBal = balance ? parseAmount(balance, currency) : 0;
  const previewBalanceNum =
    Number.isFinite(parsedPreviewBal) && parsedPreviewBal > 0 ? parsedPreviewBal : 0;

  const resolvedSkin = useMemo(
    () =>
      resolveCardSkin({
        name: name.trim() || `${normalizedType} Account`,
        type: normalizedType,
        cardSkin,
      }),
    [name, normalizedType, cardSkin]
  );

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
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader
        title="New Account"
        subtitle="Add a bank, cash, or e-wallet account"
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        extraBottomSpace={28}
      >
        {/* 1. Live Portrait Card Preview (1:1 WYSIWYG with Home carousel) */}
        <View style={styles.previewWrap}>
          <View style={styles.previewCardShadow}>
            <WalletCardVisual
              wallet={{
                id: 'new_preview',
                name: name.trim() || `${normalizedType} Account`,
                type: normalizedType,
                balance: previewBalanceNum,
                currency,
                color: Palette.primary,
                accountNumber,
                cardSkin,
              }}
              width={160}
              privacyMode={privacyMode}
            />
          </View>
        </View>

        {/* 2. Frameless Centered Starting Balance Hero (1:1 REKA v2 Modal Pattern) */}
        <View style={styles.amountHeroStage}>
          <Text style={styles.amountHeroEyebrow}>STARTING BALANCE</Text>
          <TouchableOpacity
            style={styles.amountHeroTrigger}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountModalVisible(true);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              privacyMode
                ? 'Starting balance, hidden in privacy mode'
                : `Starting balance, ${balance || '0'} ${currency}`
            }
          >
            <Text style={styles.amountHeroCurrency}>
              {currency === 'IDR' ? 'Rp' : '$'}
            </Text>
            <Text
              style={[
                styles.amountHeroValue,
                !balance && styles.amountHeroPlaceholder,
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
          <Text style={styles.amountHeroHint}>Tap to set opening balance</Text>
        </View>

        {/* 3. Unified Warm-White Account Details Card (Grouped Form) */}
        <View style={styles.detailsCard}>
          <Text style={styles.fieldLabel}>Account Type</Text>
          <AnchoredDropdown
            value={normalizedType}
            options={typeDropdownOptions}
            onSelect={(val) => onChangeType(val as AccountType)}
            accessibilityLabel="Account type"
          />

          <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>
            Account Name <Text style={styles.requiredStar}>*</Text>
          </Text>
          <StableTextInput
            style={styles.textInput}
            placeholder="e.g. BCA, GoPay, Cash Wallet"
            placeholderTextColor={Palette.mutedSoft}
            value={name}
            onChangeText={onChangeName}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
            maxLength={40}
          />

          {/* Compact Flat Tonal Presets Strip */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipsRow}
          >
            {orderedPresets.map((preset) => {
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
                    const config = PRESET_CONFIG[preset];
                    onChangeName(preset);
                    if (config) {
                      onChangeType(config.type);
                    }
                  }}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Preset ${preset}`}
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

          <Text style={styles.fieldLabel}>Account Number / Note (Optional)</Text>
          <StableTextInput
            style={styles.textInput}
            placeholder="e.g. 1234 5678 or main savings"
            placeholderTextColor={Palette.mutedSoft}
            value={accountNumber}
            onChangeText={onChangeAccountNumber}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
            maxLength={40}
            accessibilityLabel="Note or account number"
          />
        </View>

        {/* 4. Progressive Disclosure Card: Card Design Customizer */}
        {onChangeCardSkin ? (
          <View style={styles.disclosureCard}>
            <Pressable
              style={({ pressed }) => [
                styles.disclosureRow,
                pressed && styles.disclosureRowPressed,
              ]}
              onPress={() => {
                AppHaptics.selection();
                Keyboard.dismiss();
                setSkinPickerOpen((prev) => !prev);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Card design, ${cardSkin ? resolvedSkin.label : `Auto ${resolvedSkin.label}`}`}
              accessibilityState={{ expanded: skinPickerOpen }}
            >
              <View style={styles.disclosureLeft}>
                <View
                  style={[
                    styles.miniCardSwatch,
                    { backgroundColor: resolvedSkin.gradient[0] },
                  ]}
                >
                  <View
                    style={[
                      styles.miniCardAccent,
                      { backgroundColor: resolvedSkin.accentColor },
                    ]}
                  />
                </View>
                <View style={styles.disclosureTextCol}>
                  <Text style={styles.disclosureTitle}>Card Design</Text>
                  <Text style={styles.disclosureSubtitle} numberOfLines={1}>
                    {cardSkin ? resolvedSkin.label : `Auto · ${resolvedSkin.label}`}
                  </Text>
                </View>
              </View>
              <AnimatedChevron open={skinPickerOpen} size={18} color={Palette.muted} />
            </Pressable>

            {skinPickerOpen ? (
              <AnimatedDisclosure>
                <View style={styles.disclosureBody}>
                  <CardSkinPickerStrip
                    selectedSkin={cardSkin}
                    accountName={name.trim() || `${normalizedType} Account`}
                    accountType={normalizedType}
                    onSelectSkin={onChangeCardSkin}
                  />
                </View>
              </AnimatedDisclosure>
            ) : null}
          </View>
        ) : null}
      </KeyboardSafeContainer>

      {/* Sticky Bottom Action */}
      {!isKeyboardVisible && (
        <View
          style={[
            styles.stickyFooter,
            {
              paddingBottom: Math.max(insets.bottom, 14),
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.confirmBtn, !canSubmit && styles.confirmBtnDisabled]}
            onPress={submit}
            disabled={!canSubmit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Create account"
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
                Create Account
              </Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      <AmountInputModal
        visible={amountModalVisible}
        title="Starting Balance"
        subtitle={name.trim() || `${normalizedType} Account`}
        initialAmount={balance}
        privacyMode={privacyMode}
        currency={currency}
        allowZero
        onConfirm={(formatted) => onChangeBalance(formatted)}
        onClose={() => setAmountModalVisible(false)}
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
    paddingTop: 10,
    paddingBottom: 24,
  },
  previewWrap: {
    alignItems: 'center',
    marginBottom: 16,
  },
  previewCardShadow: {
    borderRadius: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },

  /* ── Frameless Centered Starting Balance Hero ─────────────────────────── */
  amountHeroStage: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 18,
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
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  amountHeroValue: {
    ...Typography.display,
    fontSize: 36,
    lineHeight: 42,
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
  amountHeroHint: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 4,
  },

  /* ── Unified Warm-White Details Card ─────────────────────────────────── */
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
  fieldLabelSpaced: {
    marginTop: 14,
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
    marginVertical: 16,
  },

  /* ── Progressive Disclosure: Card Design ─────────────────────────────── */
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
  miniCardSwatch: {
    width: 34,
    height: 24,
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(20, 20, 19, 0.14)',
  },
  miniCardAccent: {
    height: 6,
    width: '100%',
    opacity: 0.9,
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
    paddingVertical: 12,
  },

  /* ── Sticky Bottom Footer ────────────────────────────────────────────── */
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
