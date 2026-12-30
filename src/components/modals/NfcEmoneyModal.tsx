import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  Settings,
  ShieldAlert,
  WifiOff,
  X,
} from 'lucide-react-native';
import {
  CARD_SKIN_REGISTRY,
  type CardSkinConfig,
  type CardSkinId,
} from '../../constants/cardSkins';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  cancelActiveNfcScan,
  formatEmoneyCardNumber,
  openDeviceNfcSettings,
  scanEmoneyCardOnce,
  type EmoneyCardReadResult,
} from '../../services/nfcEmoneyService';
import { FontFamily, Palette, Typography } from '../../theme/tokens';
import { formatCurrency } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { CardBrandLogo } from '../CardBrandLogo';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';

interface NfcEmoneyModalProps {
  visible: boolean;
  onClose: () => void;
}

type ModalPhase =
  | 'scanning'
  | 'result'
  | 'disabled'
  | 'unsupported'
  | 'error';

export const NfcEmoneyModal: React.FC<NfcEmoneyModalProps> = ({
  visible,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [phase, setPhase] = useState<ModalPhase>('scanning');
  const [cardResult, setCardResult] = useState<EmoneyCardReadResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [debugLog, setDebugLog] = useState<string>('');
  const [debugOpen, setDebugOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<'card' | 'log' | null>(null);
  const [scanAttempt, setScanAttempt] = useState<number>(0);

  const [pulseAnim] = useState(() => new Animated.Value(0));
  const sessionSeqRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingForSettingsReturnRef = useRef(false);

  useSyncOnChange([visible], () => {
    if (visible) {
      setPhase('scanning');
      setCardResult(null);
      setStatusMessage('');
      setDebugLog('');
      setDebugOpen(false);
      setCopiedKey(null);
      setScanAttempt((n) => n + 1);
    }
  });

  const triggerRescan = useCallback(() => {
    setPhase('scanning');
    setCardResult(null);
    setStatusMessage('');
    setDebugLog('');
    setDebugOpen(false);
    setCopiedKey(null);
    setScanAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!visible) {
      waitingForSettingsReturnRef.current = false;
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      return;
    }

    const seq = sessionSeqRef.current + 1;
    sessionSeqRef.current = seq;
    let active = true;

    scanEmoneyCardOnce()
      .then((outcome) => {
        if (!active || sessionSeqRef.current !== seq) return;

        if (outcome.status === 'ok' && outcome.card) {
          AppHaptics.success();
          setCardResult(outcome.card);
          setDebugLog(outcome.debugLog || outcome.card.debugLog || '');
          setPhase('result');
          return;
        }

        if (outcome.status === 'cancelled') {
          return;
        }

        if (outcome.status === 'disabled') {
          AppHaptics.medium();
          setStatusMessage(
            outcome.errorMessage ||
              'NFC is turned off on this device. Enable NFC in system settings to scan your card.'
          );
          setPhase('disabled');
          return;
        }

        if (outcome.status === 'unsupported') {
          setStatusMessage(
            outcome.errorMessage || 'This device does not support NFC card scanning.'
          );
          setPhase('unsupported');
          return;
        }

        AppHaptics.error();
        setStatusMessage(
          outcome.errorMessage ||
            'Could not read the card. Hold it flat against the back of your phone and try again.'
        );
        setDebugLog(outcome.debugLog || '');
        setPhase('error');
      })
      .catch(() => {
        if (!active || sessionSeqRef.current !== seq) return;
        AppHaptics.error();
        setStatusMessage('Could not read the card. Hold it steady and try again.');
        setPhase('error');
      });

    return () => {
      active = false;
      sessionSeqRef.current += 1;
      void cancelActiveNfcScan();
    };
  }, [visible, scanAttempt]);

  // Auto-resume scanning if user returns from Android NFC settings
  useEffect(() => {
    if (!visible) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && waitingForSettingsReturnRef.current) {
        waitingForSettingsReturnRef.current = false;
        triggerRescan();
      }
    });
    return () => sub.remove();
  }, [visible, triggerRescan]);

  // Calm breathing halo while scanning (no flashing)
  useEffect(() => {
    if (!visible || phase !== 'scanning') {
      pulseAnim.stopAnimation();
      pulseAnim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, phase, pulseAnim]);

  const handleClose = useCallback(() => {
    AppHaptics.light();
    sessionSeqRef.current += 1;
    void cancelActiveNfcScan();
    onClose();
  }, [onClose]);

  const handleOpenNfcSettings = useCallback(async () => {
    AppHaptics.light();
    waitingForSettingsReturnRef.current = true;
    await openDeviceNfcSettings();
  }, []);

  const handleCopy = useCallback(async (text: string, key: 'card' | 'log') => {
    if (!text) return;
    await Clipboard.setStringAsync(text);
    AppHaptics.light();
    setCopiedKey(key);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1800);
  }, []);

  const skinKey = (cardResult?.skinId || '') as CardSkinId;
  const resolvedSkin: CardSkinConfig =
    (skinKey && CARD_SKIN_REGISTRY[skinKey]) || CARD_SKIN_REGISTRY.mandiri_emoney;

  const formattedCardNumber = cardResult?.cardNumber
    ? formatEmoneyCardNumber(cardResult.cardNumber)
    : '';

  const ringScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.18],
  });
  const ringOpacity = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.34, 0.08],
  });

  return (
    <BottomSheetModal visible={visible} onClose={handleClose}>
      <View style={styles.header}>
        <View
          style={styles.dragHandle}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.titleRow}>
          <Text style={styles.title}>Check E-Money Card</Text>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={handleClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Close NFC card checker"
          >
            <X size={16} color={Palette.muted} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.body,
          { paddingBottom: Math.max(insets.bottom, 16) + 12 },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {phase === 'scanning' && (
          <View style={styles.stateContainer}>
            <View style={styles.radarWrap}>
              <Animated.View
                style={[
                  styles.radarRing,
                  {
                    transform: [{ scale: ringScale }],
                    opacity: ringOpacity,
                  },
                ]}
              />
              <View style={styles.radarCore}>
                <ContactlessCardIcon size={34} color={Palette.primary} />
              </View>
            </View>
            <Text style={styles.stateTitle}>Ready to Scan</Text>
            <Text style={styles.stateSubtitle}>
              Hold your e-money card flat against the back of your phone for 1–2 seconds.
            </Text>
            <Text style={styles.supportedList}>
              Mandiri e-Money · BCA Flazz · BNI TapCash · BRI BRIZZI · JakCard
            </Text>
            <TouchableOpacity
              style={styles.secondaryFullBtn}
              onPress={handleClose}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Cancel NFC scan"
            >
              <Text style={styles.secondaryFullBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}

        {phase === 'disabled' && (
          <View style={styles.stateContainer}>
            <View style={[styles.statusBadge, { backgroundColor: Palette.tintWarning }]}>
              <WifiOff size={26} color={Palette.accentAmber} />
            </View>
            <Text style={styles.stateTitle}>NFC is Turned Off</Text>
            <Text style={styles.stateSubtitle}>{statusMessage}</Text>
            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, styles.btnFlex]}
                onPress={handleClose}
                activeOpacity={0.78}
              >
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
              {Platform.OS === 'android' && (
                <TouchableOpacity
                  style={[styles.primaryBtn, styles.btnFlex]}
                  onPress={handleOpenNfcSettings}
                  activeOpacity={0.82}
                >
                  <Settings size={15} color={Palette.white} />
                  <Text style={styles.primaryBtnText}>NFC Settings</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {phase === 'unsupported' && (
          <View style={styles.stateContainer}>
            <View style={[styles.statusBadge, { backgroundColor: Palette.surfaceSoft }]}>
              <ShieldAlert size={26} color={Palette.muted} />
            </View>
            <Text style={styles.stateTitle}>NFC Unavailable</Text>
            <Text style={styles.stateSubtitle}>{statusMessage}</Text>
            <TouchableOpacity
              style={styles.primaryFullBtn}
              onPress={handleClose}
              activeOpacity={0.82}
            >
              <Text style={styles.primaryBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        )}

        {phase === 'error' && (
          <View style={styles.stateContainer}>
            <View style={[styles.statusBadge, { backgroundColor: '#FDF2F2' }]}>
              <AlertCircle size={26} color={Palette.error} />
            </View>
            <Text style={styles.stateTitle}>Could Not Read Card</Text>
            <Text style={styles.stateSubtitle}>{statusMessage}</Text>

            {__DEV__ && debugLog ? (
              <View style={styles.debugBox}>
                <TouchableOpacity
                  style={styles.debugToggle}
                  onPress={() => setDebugOpen((v) => !v)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.debugToggleText}>Dev APDU Log</Text>
                  {debugOpen ? (
                    <ChevronUp size={15} color={Palette.muted} />
                  ) : (
                    <ChevronDown size={15} color={Palette.muted} />
                  )}
                </TouchableOpacity>
                {debugOpen && (
                  <View style={styles.debugBody}>
                    <Text style={styles.debugMono} selectable>
                      {debugLog}
                    </Text>
                    <TouchableOpacity
                      style={styles.debugCopyBtn}
                      onPress={() => handleCopy(debugLog, 'log')}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.debugCopyText}>
                        {copiedKey === 'log' ? 'Copied' : 'Copy Log'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ) : null}

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, styles.btnFlex]}
                onPress={handleClose}
                activeOpacity={0.78}
              >
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, styles.btnFlex]}
                onPress={() => {
                  AppHaptics.light();
                  triggerRescan();
                }}
                activeOpacity={0.82}
              >
                <RefreshCw size={15} color={Palette.white} />
                <Text style={styles.primaryBtnText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {phase === 'result' && cardResult && (
          <View style={styles.resultWrap}>
            {/* Authentic E-Money Card Surface */}
            <View
              style={[
                styles.cardSurface,
                { borderColor: resolvedSkin.borderColor },
              ]}
            >
              <Svg
                style={StyleSheet.absoluteFill}
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                viewBox="0 0 100 100"
              >
                <Defs>
                  <LinearGradient id="nfcCardGrad" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0%" stopColor={resolvedSkin.gradient[0]} />
                    <Stop offset="52%" stopColor={resolvedSkin.gradient[1]} />
                    <Stop offset="100%" stopColor={resolvedSkin.gradient[2]} />
                  </LinearGradient>
                </Defs>
                <Rect x="0" y="0" width="100" height="100" fill="url(#nfcCardGrad)" />
              </Svg>

              <View style={styles.cardTopRow}>
                <CardBrandLogo skin={resolvedSkin} variant="compact" />
                <ContactlessCardIcon
                  size={18}
                  color={resolvedSkin.secondaryText}
                />
              </View>

              <View style={styles.cardBalanceBlock}>
                <Text
                  style={[
                    styles.cardBalanceLabel,
                    { color: resolvedSkin.secondaryText },
                  ]}
                >
                  {cardResult.balanceKnown ? 'Card Balance' : cardResult.cardName}
                </Text>
                {cardResult.balanceKnown ? (
                  <Text
                    style={[
                      styles.cardBalanceValue,
                      { color: resolvedSkin.primaryText },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {formatCurrency(cardResult.balance, 'IDR')}
                  </Text>
                ) : (
                  <Text
                    style={[
                      styles.cardProtectedValue,
                      { color: resolvedSkin.primaryText },
                    ]}
                  >
                    Balance Protected on Chip
                  </Text>
                )}
              </View>

              <View style={styles.cardBottomRow}>
                <View style={styles.cardNumberCol}>
                  <Text
                    style={[
                      styles.cardNumberLabel,
                      { color: resolvedSkin.secondaryText },
                    ]}
                  >
                    {formattedCardNumber ? cardResult.cardName : 'Chip UID'}
                  </Text>
                  <Text
                    style={[
                      styles.cardNumberText,
                      { color: resolvedSkin.primaryText },
                    ]}
                    numberOfLines={1}
                  >
                    {formattedCardNumber || cardResult.uid || 'Read-only card'}
                  </Text>
                </View>

                {formattedCardNumber || cardResult.uid ? (
                  <TouchableOpacity
                    style={[
                      styles.copyChipBtn,
                      {
                        backgroundColor: resolvedSkin.isDarkBackground
                          ? 'rgba(255,255,255,0.16)'
                          : 'rgba(20,16,2,0.10)',
                      },
                    ]}
                    onPress={() =>
                      handleCopy(
                        cardResult.cardNumber || cardResult.uid,
                        'card'
                      )
                    }
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel="Copy card number"
                  >
                    {copiedKey === 'card' ? (
                      <Check size={13} color={resolvedSkin.primaryText} />
                    ) : (
                      <Copy size={13} color={resolvedSkin.primaryText} />
                    )}
                    <Text
                      style={[
                        styles.copyChipText,
                        { color: resolvedSkin.primaryText },
                      ]}
                    >
                      {copiedKey === 'card' ? 'Copied' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {!cardResult.balanceKnown && (
              <Text style={styles.protectedHint}>
                Card recognized, but this card generation encrypts its balance on the chip.
              </Text>
            )}

            {/* Optional Read-Only Chip History */}
            {cardResult.recentTransactions.length > 0 && (
              <View style={styles.historySection}>
                <Text style={styles.historyHeading}>Recent Card Activity</Text>
                <View style={styles.historyList}>
                  {cardResult.recentTransactions.map((item, idx) => {
                    const isTopUp = item.type === 'Top Up';
                    const isLast = idx === cardResult.recentTransactions.length - 1;
                    return (
                      <View
                        key={`${item.date}_${item.amount}_${idx}`}
                        style={[styles.historyRow, !isLast && styles.historyRowBorder]}
                      >
                        <View style={styles.historyLeft}>
                          <Text style={styles.historyTitle} numberOfLines={1}>
                            {item.location || item.type}
                          </Text>
                          <Text style={styles.historyDate} numberOfLines={1}>
                            {item.date}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.historyAmount,
                            { color: isTopUp ? Palette.accentTeal : Palette.ink },
                          ]}
                        >
                          {isTopUp ? '+' : '−'}
                          {formatCurrency(item.amount, 'IDR')}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            <Text style={styles.readOnlyFootnote}>
              Read-only check — your REKA accounts and history are not changed.
            </Text>

            {__DEV__ && debugLog ? (
              <View style={styles.debugBox}>
                <TouchableOpacity
                  style={styles.debugToggle}
                  onPress={() => setDebugOpen((v) => !v)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.debugToggleText}>Dev APDU Log</Text>
                  {debugOpen ? (
                    <ChevronUp size={15} color={Palette.muted} />
                  ) : (
                    <ChevronDown size={15} color={Palette.muted} />
                  )}
                </TouchableOpacity>
                {debugOpen && (
                  <View style={styles.debugBody}>
                    <Text style={styles.debugMono} selectable>
                      {debugLog}
                    </Text>
                    <TouchableOpacity
                      style={styles.debugCopyBtn}
                      onPress={() => handleCopy(debugLog, 'log')}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.debugCopyText}>
                        {copiedKey === 'log' ? 'Copied' : 'Copy Log'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ) : null}

            <View style={styles.btnRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, styles.btnFlex]}
                onPress={() => {
                  AppHaptics.light();
                  triggerRescan();
                }}
                activeOpacity={0.78}
              >
                <RefreshCw size={14} color={Palette.ink} />
                <Text style={styles.secondaryBtnText}>Scan Another</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, styles.btnFlex]}
                onPress={handleClose}
                activeOpacity={0.82}
              >
                <Text style={styles.primaryBtnText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingTop: 10,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
    alignSelf: 'center',
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...Typography.heading,
    fontSize: 18,
    color: Palette.ink,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    maxHeight: 540,
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  stateContainer: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  radarWrap: {
    width: 104,
    height: 104,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  radarRing: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Palette.primary,
  },
  radarCore: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stateTitle: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 17,
    color: Palette.ink,
    marginBottom: 6,
    textAlign: 'center',
  },
  stateSubtitle: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 13.5,
    lineHeight: 20,
    color: Palette.muted,
    textAlign: 'center',
    maxWidth: 310,
    marginBottom: 14,
  },
  supportedList: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 11.5,
    lineHeight: 17,
    color: Palette.mutedSoft,
    textAlign: 'center',
    marginBottom: 22,
  },
  resultWrap: {
    paddingTop: 4,
  },
  cardSurface: {
    borderRadius: 20,
    overflow: 'hidden',
    padding: 20,
    borderWidth: 1,
    minHeight: 176,
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBalanceBlock: {
    marginVertical: 14,
  },
  cardBalanceLabel: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 12,
    marginBottom: 4,
  },
  cardBalanceValue: {
    fontFamily: FontFamily.mono,
    fontWeight: '700',
    fontSize: 28,
    letterSpacing: -0.6,
  },
  cardProtectedValue: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 18,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardNumberCol: {
    flex: 1,
    minWidth: 0,
  },
  cardNumberLabel: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 11,
    marginBottom: 2,
  },
  cardNumberText: {
    fontFamily: FontFamily.mono,
    fontWeight: '500',
    fontSize: 13,
    letterSpacing: 0.4,
  },
  copyChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 30,
    minWidth: 74,
    borderRadius: 999,
  },
  copyChipText: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 12,
  },
  protectedHint: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.muted,
    marginBottom: 12,
  },
  historySection: {
    marginTop: 2,
    marginBottom: 12,
  },
  historyHeading: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 12,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  historyList: {
    borderRadius: 14,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    gap: 12,
  },
  historyRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairlineSoft,
  },
  historyLeft: {
    flex: 1,
    minWidth: 0,
  },
  historyTitle: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 13.5,
    color: Palette.ink,
  },
  historyDate: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  historyAmount: {
    fontFamily: FontFamily.mono,
    fontWeight: '600',
    fontSize: 13,
  },
  readOnlyFootnote: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 12,
    color: Palette.mutedSoft,
    textAlign: 'center',
    marginBottom: 16,
  },
  debugBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.surfaceSoft,
    marginBottom: 14,
    overflow: 'hidden',
  },
  debugToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  debugToggleText: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 12,
    color: Palette.muted,
  },
  debugBody: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    paddingTop: 8,
  },
  debugMono: {
    fontFamily: FontFamily.mono,
    fontWeight: '400',
    fontSize: 10.5,
    lineHeight: 15,
    color: Palette.ink,
  },
  debugCopyBtn: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  debugCopyText: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 11.5,
    color: Palette.ink,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  btnFlex: {
    flex: 1,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: Palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryFullBtn: {
    height: 46,
    width: '100%',
    borderRadius: 14,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 14.5,
    color: Palette.white,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryFullBtn: {
    height: 46,
    width: '100%',
    borderRadius: 14,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 14.5,
    color: Palette.ink,
  },
  secondaryFullBtnText: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 14.5,
    color: Palette.ink,
  },
});
