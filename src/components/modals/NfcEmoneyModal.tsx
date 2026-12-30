import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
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
import { CardBrandArtwork } from '../CardBrandArtwork';
import { CardBrandLogo } from '../CardBrandLogo';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import {
  AnimatedChevron,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';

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
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const svgInstanceId = useId();
  const [measuredWidth, setMeasuredWidth] = useState<number>(0);
  const [phase, setPhase] = useState<ModalPhase>('scanning');
  const [cardResult, setCardResult] = useState<EmoneyCardReadResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [debugLog, setDebugLog] = useState<string>('');
  const [debugOpen, setDebugOpen] = useState<boolean>(false);
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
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
      setHistoryOpen(false);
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
    setHistoryOpen(false);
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

  const handleResultLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0) {
      setMeasuredWidth((prev) => (prev === w ? prev : w));
    }
  }, []);

  const skinKey = (cardResult?.skinId || '') as CardSkinId;
  const resolvedSkin: CardSkinConfig =
    (skinKey && CARD_SKIN_REGISTRY[skinKey]) || CARD_SKIN_REGISTRY.mandiri_emoney;
  const safeSvgId = `nfc_${resolvedSkin.id}_${svgInstanceId}`.replace(/[^a-zA-Z0-9_]/g, '_');

  // Exact pixel dimensions (ISO/IEC 7810 ID-1 1.586:1 landscape) so Android react-native-svg
  // fills 100% of the card shell cleanly without percentage-padding clipping.
  const availableCardWidth = measuredWidth > 0 ? measuredWidth : Math.max(240, windowWidth - 40);
  const cardWidth = Math.max(220, Math.min(availableCardWidth, 316));
  const cardHeight = Math.round(cardWidth / 1.586);
  const hasBuiltInCenterLogo = resolvedSkin.id === 'bni_tapcash';

  const formattedCardNumber = cardResult?.cardNumber
    ? formatEmoneyCardNumber(cardResult.cardNumber)
    : '';
  const copyTargetValue = cardResult?.cardNumber || cardResult?.uid || '';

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
        style={{ maxHeight: Math.round(windowHeight * 0.82) }}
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
              Hold card behind your phone
            </Text>
            <Text style={styles.supportedList}>
              e-Money · Flazz · TapCash · BRIZZI · JakCard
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

            {debugLog ? (
              <View style={styles.debugBox}>
                <TouchableOpacity
                  style={styles.debugToggle}
                  onPress={() => setDebugOpen((v) => !v)}
                  activeOpacity={0.75}
                >
                  <Text style={styles.debugToggleText}>Scan Details</Text>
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
          <View style={styles.resultWrap} onLayout={handleResultLayout}>
            {/* 1. Authentic Physical Card Visual (ISO ID-1 1.586:1, exact pixel artwork) */}
            <View
              style={[
                styles.cardShadowWrap,
                { width: cardWidth, height: cardHeight },
              ]}
            >
              <View
                style={[
                  styles.cardShell,
                  {
                    width: cardWidth,
                    height: cardHeight,
                    borderColor: resolvedSkin.borderColor,
                    backgroundColor: resolvedSkin.gradient[1],
                  },
                ]}
              >
                <CardBrandArtwork
                  skin={resolvedSkin}
                  width={cardWidth}
                  height={cardHeight}
                  svgId={safeSvgId}
                />

                <View style={styles.cardOverlay}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardBrandSlot}>
                      {!hasBuiltInCenterLogo ? (
                        <CardBrandLogo skin={resolvedSkin} variant="landscape" />
                      ) : null}
                    </View>
                    <View style={styles.cardContactlessBadge}>
                      <ContactlessCardIcon
                        size={17}
                        color={resolvedSkin.primaryText}
                      />
                    </View>
                  </View>

                  {!hasBuiltInCenterLogo ? (
                    <View style={styles.cardFooterRow}>
                      <Text
                        style={[
                          styles.cardIssuerFoot,
                          { color: resolvedSkin.secondaryText },
                        ]}
                        numberOfLines={1}
                      >
                        {resolvedSkin.issuerTag || 'E-Money'}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            {/* 2. Unified Warm-White Hero Balance & Card Details */}
            <View style={styles.summaryCard}>
              <View style={styles.balanceHero}>
                <Text style={styles.balanceEyebrow}>Card Balance</Text>
                {cardResult.balanceKnown ? (
                  <Text
                    style={styles.balanceHeroValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.62}
                  >
                    {formatCurrency(cardResult.balance, 'IDR')}
                  </Text>
                ) : (
                  <>
                    <Text style={styles.balanceProtectedTitle}>
                      Balance Protected
                    </Text>
                    <Text style={styles.balanceProtectedHint}>
                      Encrypted on this card chip.
                    </Text>
                  </>
                )}
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.detailRows}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Card</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>
                    {cardResult.cardName}
                  </Text>
                </View>

                {copyTargetValue ? (
                  <View style={styles.detailNumberRow}>
                    <View style={styles.detailNumberCol}>
                      <Text style={styles.detailLabel}>
                        {formattedCardNumber ? 'Card Number' : 'Chip UID'}
                      </Text>
                      <Text
                        style={styles.detailMonoValue}
                        numberOfLines={1}
                        selectable
                      >
                        {formattedCardNumber || cardResult.uid}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.copyBtn,
                        copiedKey === 'card' && styles.copyBtnCopied,
                      ]}
                      onPress={() => handleCopy(copyTargetValue, 'card')}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Copy card number"
                    >
                      {copiedKey === 'card' ? (
                        <Check size={13} color={Palette.accentTeal} />
                      ) : (
                        <Copy size={13} color={Palette.ink} />
                      )}
                      <Text
                        style={[
                          styles.copyBtnText,
                          copiedKey === 'card' && styles.copyBtnTextCopied,
                        ]}
                      >
                        {copiedKey === 'card' ? 'Copied' : 'Copy'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>

              {cardResult.recentTransactions.length > 0 ? (
                <>
                  <View style={styles.summaryDivider} />
                  <TouchableOpacity
                    style={styles.historyToggleRow}
                    onPress={() => {
                      AppHaptics.selection();
                      triggerSmoothLayout();
                      setHistoryOpen((prev) => !prev);
                    }}
                    activeOpacity={0.72}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: historyOpen }}
                    accessibilityLabel={`Toggle card history, ${cardResult.recentTransactions.length} entries`}
                  >
                    <Text style={styles.historyToggleLabel}>
                      {`Card History (${cardResult.recentTransactions.length})`}
                    </Text>
                    <AnimatedChevron open={historyOpen} size={15} color={Palette.muted} />
                  </TouchableOpacity>

                  {historyOpen ? (
                    <AnimatedDisclosure>
                      <View style={styles.historyList}>
                        {cardResult.recentTransactions.map((item, idx) => {
                          const isTopUp = item.type === 'Top Up';
                          const isLast = idx === cardResult.recentTransactions.length - 1;
                          return (
                            <View
                              key={`${item.timestampMs}_${item.amount}_${idx}`}
                              style={[
                                styles.historyRow,
                                !isLast && styles.historyRowBorder,
                              ]}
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
                                  { color: isTopUp ? Palette.success : Palette.ink },
                                ]}
                              >
                                {isTopUp ? '+' : '−'}
                                {formatCurrency(item.amount, 'IDR')}
                              </Text>
                            </View>
                          );
                        })}
                      </View>
                    </AnimatedDisclosure>
                  ) : null}
                </>
              ) : null}
            </View>

            <Text style={styles.readOnlyFootnote}>
              Read-only check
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
    paddingTop: 6,
  },
  cardShadowWrap: {
    alignSelf: 'center',
    borderRadius: 18,
    marginBottom: 14,
    shadowColor: '#12100E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 5,
  },
  cardShell: {
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
  },
  cardOverlay: {
    flex: 1,
    paddingHorizontal: 18,
    paddingVertical: 15,
    justifyContent: 'space-between',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardBrandSlot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
  },
  cardContactlessBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15,23,42,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  cardIssuerFoot: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 11.5,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  summaryCard: {
    borderRadius: 18,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginBottom: 12,
    overflow: 'hidden',
  },
  balanceHero: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
  },
  balanceEyebrow: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 11,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: Palette.muted,
    marginBottom: 6,
  },
  balanceHeroValue: {
    fontFamily: FontFamily.mono,
    fontWeight: '700',
    fontSize: 32,
    letterSpacing: -0.8,
    color: Palette.ink,
    includeFontPadding: false,
  },
  balanceProtectedTitle: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 17,
    color: Palette.ink,
    textAlign: 'center',
  },
  balanceProtectedHint: {
    fontFamily: FontFamily.sans,
    fontWeight: '400',
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.muted,
    textAlign: 'center',
    marginTop: 4,
    maxWidth: 280,
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairlineSoft,
    marginHorizontal: 16,
  },
  detailRows: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 11,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  detailNumberCol: {
    flex: 1,
    minWidth: 0,
  },
  detailLabel: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 12.5,
    color: Palette.muted,
  },
  detailValue: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 13.5,
    color: Palette.ink,
    flexShrink: 1,
    textAlign: 'right',
  },
  detailMonoValue: {
    fontFamily: FontFamily.mono,
    fontWeight: '600',
    fontSize: 13.5,
    letterSpacing: 0.35,
    color: Palette.ink,
    marginTop: 2,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    width: 78,
    height: 30,
    borderRadius: 999,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  copyBtnCopied: {
    backgroundColor: Palette.tintIncome,
    borderColor: 'rgba(20,89,74,0.22)',
  },
  copyBtnText: {
    fontFamily: FontFamily.sans,
    fontWeight: '600',
    fontSize: 12,
    color: Palette.ink,
  },
  copyBtnTextCopied: {
    color: Palette.accentTeal,
  },
  historyToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  historyToggleLabel: {
    fontFamily: FontFamily.sans,
    fontWeight: '500',
    fontSize: 13,
    color: Palette.ink,
  },
  historyList: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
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
    fontSize: 13,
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
    fontVariant: ['tabular-nums'],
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
