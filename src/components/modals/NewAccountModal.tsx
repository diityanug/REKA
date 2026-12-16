import React, { useMemo, useState } from 'react';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  View,
  Text,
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
  Plus,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { Palette, Typography } from '../../theme/tokens';
import { CurrencyType, AccountType } from '../../types';
import { ACCOUNT_PRESETS } from '../../constants/presets';
import { AppHaptics } from '../../utils/haptics';
import { convertAmountInputForCurrency, parseAmount } from '../../utils/formatters';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { BottomSheetModal } from '../BottomSheetModal';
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
  lockCurrency?: boolean;
  exchangeRate?: number;
  onChangeName: (text: string) => void;
  onChangeType: (type: AccountType) => void;
  onChangeCurrency: (currency: CurrencyType) => void;
  onChangeBalance: (text: string) => void;
  onChangeAccountNumber: (text: string) => void;
  onChangeCardSkin?: (skinId: string) => void;
  onCreate: () => void | Promise<void>;
  onClose: () => void;
}

// A preset fills name, type AND currency together so no stale value survives.
const PRESET_CONFIG: Record<string, { type: AccountType; currency: CurrencyType }> = {
  BCA: { type: 'Bank', currency: 'IDR' },
  Mandiri: { type: 'Bank', currency: 'IDR' },
  BNI: { type: 'Bank', currency: 'IDR' },
  BRI: { type: 'Bank', currency: 'IDR' },
  BSI: { type: 'Bank', currency: 'IDR' },
  SeaBank: { type: 'Bank', currency: 'IDR' },
  neobank: { type: 'Bank', currency: 'IDR' },
  blu: { type: 'Bank', currency: 'IDR' },
  'Bank Jago': { type: 'Bank', currency: 'IDR' },
  Krom: { type: 'Bank', currency: 'IDR' },
  Jenius: { type: 'Bank', currency: 'IDR' },
  Superbank: { type: 'Bank', currency: 'IDR' },
  'Bank Saqu': { type: 'Bank', currency: 'IDR' },
  'Allo Bank': { type: 'Bank', currency: 'IDR' },
  hibank: { type: 'Bank', currency: 'IDR' },
  'LINE Bank': { type: 'Bank', currency: 'IDR' },
  'Bank Aladin': { type: 'Bank', currency: 'IDR' },
  'CIMB Niaga': { type: 'Bank', currency: 'IDR' },
  OCBC: { type: 'Bank', currency: 'IDR' },
  PermataBank: { type: 'Bank', currency: 'IDR' },
  Danamon: { type: 'Bank', currency: 'IDR' },
  BTN: { type: 'Bank', currency: 'IDR' },
  Maybank: { type: 'Bank', currency: 'IDR' },
  'Bank Mega': { type: 'Bank', currency: 'IDR' },
  UOB: { type: 'Bank', currency: 'IDR' },
  digibank: { type: 'Bank', currency: 'IDR' },
  GoPay: { type: 'E-Wallet', currency: 'IDR' },
  OVO: { type: 'E-Wallet', currency: 'IDR' },
  DANA: { type: 'E-Wallet', currency: 'IDR' },
  ShopeePay: { type: 'E-Wallet', currency: 'IDR' },
  LinkAja: { type: 'E-Wallet', currency: 'IDR' },
  AstraPay: { type: 'E-Wallet', currency: 'IDR' },
  'i.saku': { type: 'E-Wallet', currency: 'IDR' },
  MotionPay: { type: 'E-Wallet', currency: 'IDR' },
  'BCA Flazz': { type: 'E-Money', currency: 'IDR' },
  'Mandiri e-Money': { type: 'E-Money', currency: 'IDR' },
  'BNI TapCash': { type: 'E-Money', currency: 'IDR' },
  'BRI BRIZZI': { type: 'E-Money', currency: 'IDR' },
  JakCard: { type: 'E-Money', currency: 'IDR' },
  JakLingko: { type: 'E-Money', currency: 'IDR' },
  KMT: { type: 'E-Money', currency: 'IDR' },
  'Cash Wallet': { type: 'Cash', currency: 'IDR' },
  'Pegadaian Emas': { type: 'Investment', currency: 'IDR' },
  'Credit Card': { type: 'Credit Card', currency: 'IDR' },
  'USD Vault': { type: 'Bank', currency: 'USD' },
};

export const NewAccountModal: React.FC<NewAccountModalProps> = ({
  visible,
  name,
  type,
  currency,
  balance,
  accountNumber,
  cardSkin = '',
  privacyMode = false,
  lockCurrency = false,
  exchangeRate,
  onChangeName,
  onChangeType,
  onChangeCurrency,
  onChangeBalance,
  onChangeAccountNumber,
  onChangeCardSkin,
  onCreate,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const [amountModalVisible, setAmountModalVisible] = useState(false);
  const [saving, setSaving] = useState<boolean>(false);

  useSyncOnChange([visible], () => {
    setAmountModalVisible(false);
    setSaving(false);
  });

  const orderedPresets = useMemo(() => {
    const selectedTypeLower = String(type || '').trim().toLowerCase();
    return [...ACCOUNT_PRESETS].sort((a, b) => {
      const aMatch = PRESET_CONFIG[a]?.type.toLowerCase() === selectedTypeLower ? 0 : 1;
      const bMatch = PRESET_CONFIG[b]?.type.toLowerCase() === selectedTypeLower ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [type]);

  const canSubmit = !saving && !!name.trim() && !!String(type).trim() && !!currency;
  const parsedPreviewBal = balance ? parseAmount(balance, currency) : 0;
  const previewBalanceNum = Number.isFinite(parsedPreviewBal) && parsedPreviewBal > 0 ? parsedPreviewBal : 0;

  const handleCurrencySelect = (nextCurr: CurrencyType) => {
    if (lockCurrency || nextCurr === currency) return;
    onChangeCurrency(nextCurr);
    if (balance) {
      onChangeBalance(convertAmountInputForCurrency(balance, currency, nextCurr, exchangeRate));
    }
  };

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
        title="New Account"
        subtitle="Add a bank, cash, or e-wallet vault"
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        extraBottomSpace={28}
      >
        {/* Live Card Skin Preview (always mounted so keyboard toggle causes zero jump) */}
        <View style={styles.previewWrap}>
          <WalletCardVisual
            wallet={{
              id: 'new_preview',
              name: name.trim() || `${type} Account`,
              type,
              balance: previewBalanceNum,
              currency,
              color: Palette.primary,
              accountNumber,
              cardSkin,
            }}
            width={260}
            privacyMode={privacyMode}
            compactPreview
          />
        </View>

        {/* Section 1: Account Name & Quick Presets */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>
            Account Name <Text style={styles.requiredStar}>*</Text>
          </Text>
          <View style={styles.inputContainer}>
            <StableTextInput
              style={styles.textInputBox}
              placeholder="e.g. BCA, Cash Wallet, Wise..."
              placeholderTextColor={Palette.mutedSoft}
              value={name}
              onChangeText={onChangeName}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              maxLength={40}
            />
          </View>

          {/* Quick Presets */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.chipsRow}
          >
            {orderedPresets.map((preset) => (
              <TouchableOpacity
                key={preset}
                style={[
                  styles.presetChip,
                  name === preset && styles.presetChipActive,
                ]}
                onPress={() => {
                  AppHaptics.selection();
                  const config = PRESET_CONFIG[preset];
                  onChangeName(preset);
                  if (config) {
                    onChangeType(config.type);
                    handleCurrencySelect(config.currency);
                  }
                }}
                activeOpacity={0.75}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel={`Preset ${preset}`}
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
          </ScrollView>
        </View>

        {/* Section 2: Account Type */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>
            Account Type <Text style={styles.requiredStar}>*</Text>
          </Text>
          <View style={styles.bentoGrid2Col}>
            {(
              [
                { key: 'Bank' as const, label: 'Bank', Icon: Building2 },
                { key: 'E-Wallet' as const, label: 'E-Wallet', Icon: Smartphone },
                { key: 'Cash' as const, label: 'Cash', Icon: Banknote },
                { key: 'Investment' as const, label: 'Investment', Icon: TrendingUp },
                { key: 'Credit Card' as const, label: 'Credit Card', Icon: CreditCard },
                { key: 'E-Money' as const, label: 'E-Money', Icon: ContactlessCardIcon },
              ] as const
            ).map(({ key, label, Icon }) => {
              const isSelected =
                type.toLowerCase() === key.toLowerCase() ||
                (key === 'Bank' && type === 'bank') ||
                (key === 'Cash' && type === 'cash') ||
                (key === 'E-Wallet' && type === 'ewallet') ||
                (key === 'Investment' && type === 'investment');
              return (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.categoryCard,
                    isSelected && styles.categoryCardSelected,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    onChangeType(key);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${label} account type`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <View
                    style={[
                      styles.iconBox,
                      {
                        backgroundColor: isSelected
                          ? Palette.primary
                          : Palette.surfaceSoft,
                      },
                    ]}
                  >
                    <Icon
                      size={16}
                      color={isSelected ? Palette.white : Palette.primary}
                    />
                  </View>
                  <Text
                    style={[
                      styles.categoryLabel,
                      isSelected && styles.categoryLabelSelected,
                    ]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Card Design Picker */}
        {onChangeCardSkin ? (
          <View style={styles.formSection}>
            <Text style={styles.sectionTitle}>Card Design</Text>
            <CardSkinPickerStrip
              selectedSkin={cardSkin}
              accountName={name.trim() || `${type} Account`}
              accountType={String(type)}
              onSelectSkin={onChangeCardSkin}
            />
          </View>
        ) : null}

        {/* Section 3: Currency */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>
            Currency <Text style={styles.requiredStar}>*</Text>
          </Text>
          <View style={styles.segmentedControl}>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                currency === 'IDR' && styles.segmentBtnActiveExpense,
                lockCurrency && currency !== 'IDR' && { opacity: 0.45 },
              ]}
              disabled={lockCurrency}
              onPress={() => {
                AppHaptics.selection();
                handleCurrencySelect('IDR');
              }}
              accessibilityRole="button"
              accessibilityLabel="Currency IDR, Indonesian Rupiah"
              accessibilityState={{ selected: currency === 'IDR', disabled: lockCurrency }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  currency === 'IDR' && styles.segmentBtnTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                IDR
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.segmentBtn,
                currency === 'USD' && styles.segmentBtnActiveIncome,
                lockCurrency && currency !== 'USD' && { opacity: 0.45 },
              ]}
              disabled={lockCurrency}
              onPress={() => {
                AppHaptics.selection();
                handleCurrencySelect('USD');
              }}
              accessibilityRole="button"
              accessibilityLabel="Currency USD, US Dollar"
              accessibilityState={{ selected: currency === 'USD', disabled: lockCurrency }}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.segmentBtnText,
                  currency === 'USD' && styles.segmentBtnTextActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                USD
              </Text>
            </TouchableOpacity>
          </View>
          {lockCurrency ? (
            <Text style={{ ...Typography.caption, color: Palette.muted, marginTop: 6 }}>
              Currency matches the transaction you are editing.
            </Text>
          ) : null}
        </View>

        {/* Section 4: Starting Balance */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Starting Balance</Text>
          <TouchableOpacity
            style={styles.amountPickerBox}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountModalVisible(true);
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={
              privacyMode
                ? 'Starting balance, hidden in privacy mode'
                : `Starting balance, ${balance || '0'} ${currency}`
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
        </View>

        {/* Section 5: Note / Account Number (Optional) */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Note / Account Number</Text>
          <View style={styles.inputContainer}>
            <StableTextInput
              style={styles.textInputBox}
              placeholder="e.g. 1234 5678 or main account note..."
              placeholderTextColor={Palette.mutedSoft}
              value={accountNumber}
              onChangeText={onChangeAccountNumber}
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
              maxLength={40}
              accessibilityLabel="Note or account number"
            />
          </View>
        </View>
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
            accessibilityLabel="Save account"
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
                <Text style={styles.confirmBtnText}>Save Account</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      <AmountInputModal
        visible={amountModalVisible}
        title="Set Starting Balance"
        subtitle={`Account balance in ${currency}`}
        initialAmount={balance}
        currency={currency}
        allowZero
        onConfirm={(formatted) => onChangeBalance(formatted)}
        onClose={() => setAmountModalVisible(false)}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  previewWrap: {
    alignItems: 'center',
    marginBottom: 18,
  },
  formSection: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  inputContainer: {
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    height: 52,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  textInputBox: {
    ...Typography.body,
    fontSize: 15,
    color: Palette.ink,
    padding: 0,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 2,
  },
  presetChip: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: 'center',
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
    fontWeight: '600',
    color: Palette.ink,
  },
  presetChipTextActive: {
    color: Palette.white,
  },
  bentoGrid2Col: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  categoryCard: {
    flex: 1,
    minWidth: '47%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: Palette.white,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
  },
  categoryCardSelected: {
    borderColor: Palette.primary,
    backgroundColor: Palette.surfaceSoft,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  categoryLabel: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
    flexShrink: 1,
  },
  categoryLabelSelected: {
    color: Palette.primary,
    fontWeight: '700',
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  segmentBtnActiveExpense: {
    backgroundColor: Palette.primary,
  },
  segmentBtnActiveIncome: {
    backgroundColor: Palette.accentTeal,
  },
  segmentBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    textAlign: 'center',
  },
  segmentBtnTextActive: {
    color: Palette.white,
    fontWeight: '700',
  },
  amountPickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    paddingHorizontal: 12,
    height: 52,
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
    color: Palette.primary,
    fontSize: 14,
  },
  amountPickerValue: {
    ...Typography.body,
    fontWeight: '700',
    color: Palette.ink,
    fontSize: 17,
    flex: 1,
  },
  amountPickerPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '400',
  },
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.white,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingVertical: 14,
    borderRadius: 14,
  },
  confirmBtnDisabled: {
    opacity: 0.5,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
