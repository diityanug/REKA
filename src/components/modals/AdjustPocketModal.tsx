import React from 'react';
import {
  View,
  Text,
  Pressable,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { Pocket, Wallet, CurrencyType } from '../../types';
import {
  formatCurrency,
  formatCurrencyNumberForInput,
  parseAmount,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';

interface AdjustPocketModalProps {
  pocket: Pocket | null;
  wallets: Wallet[];
  pockets?: Pocket[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  mode: 'allocate' | 'release';
  amount: string;
  onChangeMode: (mode: 'allocate' | 'release') => void;
  onChangeAmount: (text: string) => void;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}

export const AdjustPocketModal: React.FC<AdjustPocketModalProps> = ({
  pocket: propPocket,
  wallets,
  pockets = [],
  activeCurrency,
  privacyMode,
  mode,
  amount,
  onChangeMode,
  onChangeAmount,
  onConfirm,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [showAmountModal, setShowAmountModal] = React.useState<boolean>(false);
  const [saving, setSaving] = React.useState<boolean>(false);
  const pocket = useLastDefined(propPocket);

  useSyncOnChange([propPocket?.id], () => {
    setShowAmountModal(false);
    setSaving(false);
  });

  const parentWallet = pocket ? wallets.find((w) => w.id === pocket.walletId) : undefined;
  const pCurrency = parentWallet ? parentWallet.currency : activeCurrency;
  const parentWalletName =
    parentWallet?.name?.trim() || (parentWallet?.type ? `${parentWallet.type} Account` : 'Account');

  // Funds of the parent account that are not assigned to any pocket yet.
  const walletPockets =
    pockets.length > 0 ? pockets : pocket ? [pocket] : [];
  const allocatedInWallet = pocket
    ? walletPockets
        .filter((p) => p.walletId === pocket.walletId)
        .reduce((sum, p) => sum + p.balance, 0)
    : 0;
  const liveAvailableToAllocate = Math.max(
    (parentWallet ? parentWallet.balance : 0) - allocatedInWallet,
    0
  );
  const liveReleaseLimit = pocket ? pocket.balance : 0;

  // Freeze balances while saving or closing so numbers and warnings never jump on confirm/close
  const isStable = !saving && !!propPocket && !!pocket;
  const displayPocketBalance =
    useLastDefined(isStable ? pocket.balance : null) ?? (pocket ? pocket.balance : 0);
  const availableToAllocate =
    useLastDefined(isStable ? liveAvailableToAllocate : null) ?? liveAvailableToAllocate;
  const releaseLimit = useLastDefined(isStable ? liveReleaseLimit : null) ?? liveReleaseLimit;
  const limit = mode === 'allocate' ? availableToAllocate : releaseLimit;

  if (!pocket) return null;

  const eps = pCurrency === 'USD' ? 0.001 : 0;
  const typedAmount = parseAmount(amount, pCurrency);
  const hasValidPositiveAmount = !isNaN(typedAmount) && typedAmount > 0;
  const exceedsLimit = !!amount && !isNaN(typedAmount) && typedAmount > limit + eps;

  const handleQuickPercent = (pct: number) => {
    if (limit <= 0) {
      AppHaptics.error();
      return;
    }
    const targetVal =
      pct >= 1 ? limit : roundCurrencyAmount(limit * pct, pCurrency);
    if (targetVal <= 0) {
      AppHaptics.error();
      return;
    }
    AppHaptics.selection();
    onChangeAmount(formatCurrencyNumberForInput(targetVal, pCurrency));
  };

  const canSubmit = !saving && hasValidPositiveAmount && !exceedsLimit;

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await onConfirm();
    } finally {
      setSaving(false);
    }
  };

  const showProjectedPreview = hasValidPositiveAmount && !exceedsLimit;
  const fromLabel = mode === 'allocate' ? `${parentWalletName} Main` : pocket.name;
  const toLabel = mode === 'allocate' ? pocket.name : `${parentWalletName} Main`;
  const fromBase = mode === 'allocate' ? availableToAllocate : displayPocketBalance;
  const toBase = mode === 'allocate' ? displayPocketBalance : availableToAllocate;
  const fromDisplay = showProjectedPreview
    ? Math.max(0, roundCurrencyAmount(fromBase - typedAmount, pCurrency))
    : fromBase;
  const toDisplay = showProjectedPreview
    ? roundCurrencyAmount(toBase + typedAmount, pCurrency)
    : toBase;

  const primaryCtaLabel = saving
    ? 'Saving...'
    : hasValidPositiveAmount && !exceedsLimit && !privacyMode
      ? mode === 'allocate'
        ? `Add ${formatCurrency(typedAmount, pCurrency, false)}`
        : `Move ${formatCurrency(typedAmount, pCurrency, false)}`
      : mode === 'allocate'
        ? 'Add to Pocket'
        : 'Move to Main';

  return (
    <BottomSheetModal
      visible={!!propPocket}
      onClose={onClose}
      maxHeight="88%"
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader
        title={pocket.name}
        subtitle={`Move funds with ${parentWalletName}`}
        onClose={onClose}
      />

      <KeyboardSafeContainer
        adaptive={true}
        contentContainerStyle={styles.scrollContent}
        extraBottomSpace={16}
      >
        {/* 1. Calm Neutral Segmented Toggle (1:1 REKA Editorial Track) */}
        <View style={styles.segmentedTrack}>
          {(
            [
              { key: 'allocate' as const, label: 'Add to Pocket', a11y: 'Add funds into this pocket' },
              { key: 'release' as const, label: 'Move to Main', a11y: 'Move funds back to main account' },
            ] as const
          ).map((opt) => {
            const active = mode === opt.key;
            return (
              <Pressable
                key={opt.key}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => {
                  if (mode === opt.key) return;
                  AppHaptics.selection();
                  onChangeMode(opt.key);
                }}
                accessibilityRole="button"
                accessibilityLabel={opt.a11y}
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.segmentBtnText, active && styles.segmentBtnTextActive]}
                  numberOfLines={1}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 2. Amount-First Hero Stage (1:1 TransferModal Style) */}
        <View style={styles.amountHeroStage}>
          <Text style={styles.amountHeroEyebrow}>AMOUNT</Text>

          <TouchableOpacity
            style={styles.amountHeroTrigger}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setShowAmountModal(true);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              privacyMode
                ? `Amount to ${mode === 'allocate' ? 'add to pocket' : 'move to main'}, hidden in privacy mode`
                : `Amount to ${mode === 'allocate' ? 'add to pocket' : 'move to main'}, ${amount || '0'} ${pCurrency}`
            }
          >
            <Text style={styles.amountHeroCurrency}>
              {pCurrency === 'IDR' ? 'Rp' : '$'}
            </Text>
            <Text
              style={[
                styles.amountHeroValue,
                !amount && styles.amountHeroPlaceholder,
                exceedsLimit && styles.amountHeroError,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
            >
              {privacyMode && amount
                ? '••••••'
                : amount || (pCurrency === 'IDR' ? '0' : '0.00')}
            </Text>
          </TouchableOpacity>

          <Text
            style={[
              styles.availableHintText,
              exceedsLimit && styles.availableHintError,
            ]}
            numberOfLines={1}
          >
            {exceedsLimit
              ? `Exceeds available (${formatCurrency(limit, pCurrency, privacyMode)})`
              : mode === 'allocate'
                ? `Available ${formatCurrency(limit, pCurrency, privacyMode)}`
                : `In pocket ${formatCurrency(limit, pCurrency, privacyMode)}`}
          </Text>

          {/* Minimal Inline Quick-Percentage Links (25% | 50% | All) */}
          <View style={styles.quickPercentRow}>
            {(
              [
                { pct: 0.25, label: '25%', a11y: 'Use 25 percent of available balance' },
                { pct: 0.5, label: '50%', a11y: 'Use 50 percent of available balance' },
                { pct: 1.0, label: 'All', a11y: 'Use all available balance' },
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
                    limit <= 0 && styles.quickPercentDimmed,
                  ]}
                  onPress={() => handleQuickPercent(item.pct)}
                  disabled={limit <= 0}
                  activeOpacity={0.65}
                  hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={item.a11y}
                  accessibilityState={{ disabled: limit <= 0 }}
                >
                  <Text style={styles.quickPercentText}>{item.label}</Text>
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* 3. Compact Live Route & Projected Balance Preview Card */}
        <View style={styles.routePreviewCard}>
          <View style={styles.routePreviewHeader}>
            <Text style={styles.routePreviewEyebrow}>
              {showProjectedPreview ? 'AFTER MOVE' : 'CURRENT BALANCES'}
            </Text>
          </View>

          <View style={styles.routeColumnsRow}>
            <View style={styles.routeCol}>
              <Text style={styles.routeColLabel} numberOfLines={1}>
                {fromLabel}
              </Text>
              <Text
                style={[
                  styles.routeColValue,
                  showProjectedPreview && styles.routeColValueMuted,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(fromDisplay, pCurrency, privacyMode)}
              </Text>
            </View>

            <View style={styles.routeArrowWrap}>
              <ArrowRight size={15} color={Palette.muted} />
            </View>

            <View style={[styles.routeCol, styles.routeColRight]}>
              <Text style={styles.routeColLabel} numberOfLines={1}>
                {toLabel}
              </Text>
              <Text
                style={[
                  styles.routeColValue,
                  showProjectedPreview && styles.routeColValuePositive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(toDisplay, pCurrency, privacyMode)}
              </Text>
            </View>
          </View>

          {pocket.targetAmount > 0 ? (
            <>
              <View style={styles.cardHairline} />
              <View style={styles.targetRow}>
                <Text style={styles.targetLabel}>Target Goal</Text>
                <Text style={styles.targetValue}>
                  {formatCurrency(pocket.targetAmount, pCurrency, privacyMode)}
                </Text>
              </View>
            </>
          ) : null}
        </View>
      </KeyboardSafeContainer>

      <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <TouchableOpacity
          style={[
            styles.confirmBtn,
            !canSubmit && styles.confirmBtnDisabled,
          ]}
          onPress={submit}
          disabled={!canSubmit}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={primaryCtaLabel}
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
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {primaryCtaLabel}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      <AmountInputModal
        visible={showAmountModal}
        title={mode === 'allocate' ? 'Add to Pocket' : 'Move to Main'}
        subtitle={`${fromLabel} → ${toLabel}`}
        initialAmount={amount}
        privacyMode={privacyMode}
        currency={pCurrency}
        validateAmount={(num) => {
          if (num > limit + eps) {
            return {
              blocked: true,
              message: `Exceeds available (${formatCurrency(limit, pCurrency, privacyMode)})`,
            };
          }
          return null;
        }}
        renderLiveMeta={() => (
          <Text style={styles.calcAvailHint} numberOfLines={1}>
            Available {formatCurrency(limit, pCurrency, privacyMode)}
          </Text>
        )}
        onConfirm={(formatted) => {
          onChangeAmount(formatted);
          setShowAmountModal(false);
        }}
        onClose={() => setShowAmountModal(false)}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetCanvas: {
    backgroundColor: Palette.canvas,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },

  /* ── 1. Calm Neutral Segmented Toggle ────────────────────────────────── */
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    marginBottom: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Palette.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.hairline,
  },
  segmentBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  segmentBtnTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },

  /* ── 2. Centered Frameless Hero Amount Stage ─────────────────────────── */
  amountHeroStage: {
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 20,
  },
  amountHeroEyebrow: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    letterSpacing: 0.9,
    marginBottom: 8,
  },
  amountHeroTrigger: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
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

  /* ── 3. Compact Live Route & Projected Balance Card ──────────────────── */
  routePreviewCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 15,
    marginBottom: 12,
  },
  routePreviewHeader: {
    marginBottom: 10,
  },
  routePreviewEyebrow: {
    ...Typography.caption,
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.muted,
    letterSpacing: 0.7,
  },
  routeColumnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  routeCol: {
    flex: 1,
  },
  routeColRight: {
    alignItems: 'flex-end',
  },
  routeColLabel: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginBottom: 3,
  },
  routeColValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
  },
  routeColValueMuted: {
    color: Palette.body,
  },
  routeColValuePositive: {
    color: Palette.accentTeal,
  },
  routeArrowWrap: {
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 12,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  targetLabel: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  targetValue: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  calcAvailHint: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },

  /* ── 4. Sticky Footer CTA ────────────────────────────────────────────── */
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
    paddingHorizontal: 16,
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
