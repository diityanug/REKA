import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  Easing,
  StyleSheet,
  Platform,
  LayoutChangeEvent,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { Wallet } from '../types';
import {
  WalletCardVisual,
  CARD_ASPECT_RATIO,
  CARD_PEEK_HEIGHT,
} from './WalletCardVisual';
import { ScalePressable } from './MotionPrimitives';
import { OverlayPortal, useOverlayLayer } from './OverlayHost';
import { useLastDefined } from '../hooks/useLastDefined';
import { AppHaptics } from '../utils/haptics';

interface AppleWalletStackProps {
  wallets: Wallet[];
  privacyMode: boolean;
  onOpenAccountDetail: (wallet: Wallet) => void;
}

/**
 * Overlapping Apple Wallet card deck built with normal-flow negative margins
 * so native Android & iOS touch hit-testing matches the visible 66pt strip 1:1.
 * - Hybrid interaction: tapping stacked back cards opens the full 1:1 card preview
 *   (second tap on the card or "Open Details" enters Account Details), while tapping
 *   the already-exposed front card opens Account Details immediately (long-press to preview).
 */
export const AppleWalletStack = React.memo<AppleWalletStackProps>(({
  wallets,
  privacyMode,
  onOpenAccountDetail,
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const initialWidth = Math.max(240, Math.round(windowWidth - 40));
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const containerWidth = measuredWidth ?? initialWidth;

  // Long-press full card preview state
  const [previewWalletId, setPreviewWalletId] = useState<string | null>(null);
  const previewIndex = previewWalletId
    ? wallets.findIndex((w) => w.id === previewWalletId)
    : -1;
  const activePreviewWallet = previewIndex >= 0 ? wallets[previewIndex] : null;
  const displayPreviewWallet = useLastDefined(activePreviewWallet);
  const previewVisible = Boolean(activePreviewWallet);

  const [overlayMounted, setOverlayMounted] = useState(false);
  const [previewAnim] = useState(() => new Animated.Value(0));

  if (previewVisible && !overlayMounted) {
    setOverlayMounted(true);
  }

  useEffect(() => {
    if (previewWalletId && previewIndex === -1) {
      setPreviewWalletId(null);
    }
  }, [previewWalletId, previewIndex]);

  useEffect(() => {
    if (previewVisible) {
      Animated.spring(previewAnim, {
        toValue: 1,
        tension: 210,
        friction: 22,
        useNativeDriver: true,
      }).start();
    } else if (overlayMounted) {
      Animated.timing(previewAnim, {
        toValue: 0,
        duration: 150,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setOverlayMounted(false);
        }
      });
    }
  }, [previewVisible, overlayMounted, previewAnim]);

  const closePreview = useCallback(() => {
    setPreviewWalletId(null);
  }, []);

  const openPreviewDetails = useCallback(() => {
    const target = activePreviewWallet || displayPreviewWallet;
    if (!previewVisible || !target) return;
    AppHaptics.light();
    closePreview();
    onOpenAccountDetail(target);
  }, [previewVisible, activePreviewWallet, displayPreviewWallet, closePreview, onOpenAccountDetail]);

  const handleBackPress = useCallback(() => {
    closePreview();
    return true;
  }, [closePreview]);

  const { overlayId } = useOverlayLayer(overlayMounted, previewVisible, handleBackPress);

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.round(e.nativeEvent.layout.width);
    if (nextW > 0 && nextW !== containerWidth) {
      setMeasuredWidth(nextW);
    }
  };

  if (wallets.length === 0) return null;

  // Keep every card in the deck full width (authentic Apple Wallet stack, no shrinking
  // on upper cards) while revealing exactly CARD_PEEK_HEIGHT (66pt) per back card.
  const cardWidth = Math.max(220, containerWidth);
  const cardHeight = Math.round(cardWidth / CARD_ASPECT_RATIO);

  const previewCardWidth = Math.max(260, Math.min(Math.round(windowWidth - 36), 380));
  const backdropOpacity = previewAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });
  const previewCardScale = previewAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1],
  });

  const canStepPrev = previewIndex > 0;
  const canStepNext = previewIndex >= 0 && previewIndex < wallets.length - 1;

  return (
    <View onLayout={handleLayout} style={styles.wrapper}>
      {wallets.map((w, idx) => {
        const marginTop = idx === 0 ? 0 : -(cardHeight - CARD_PEEK_HEIGHT);
        const isFrontCard = idx === wallets.length - 1;

        return (
          <View
            key={w.id}
            style={[
              styles.cardSlot,
              {
                marginTop,
                height: cardHeight,
                zIndex: idx + 1,
                ...Platform.select({
                  ios: {
                    shadowColor: '#0F172A',
                    shadowOffset: { width: 0, height: idx === 0 ? 2 : -2 },
                    shadowOpacity: 0.16,
                    shadowRadius: 8,
                  },
                  android: {
                    elevation: 3 + idx,
                  },
                }),
              },
            ]}
          >
            <ScalePressable
              scaleTo={0.975}
              activeOpacity={0.92}
              pressDelay={16}
              delayLongPress={320}
              onPress={() => {
                AppHaptics.light();
                if (isFrontCard) {
                  onOpenAccountDetail(w);
                } else {
                  setPreviewWalletId(w.id);
                }
              }}
              onLongPress={() => {
                AppHaptics.medium();
                setPreviewWalletId(w.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${w.name}, ${w.type}, ${w.currency}`}
              accessibilityHint={
                isFrontCard
                  ? 'Tap to open account details, press and hold to preview full card'
                  : 'Tap to preview full card'
              }
            >
              <WalletCardVisual
                wallet={w}
                width={cardWidth}
                privacyMode={privacyMode}
              />
            </ScalePressable>
          </View>
        );
      })}

      {/* Full-Size 1:1 Card Preview Overlay (triggered via long-press) */}
      <OverlayPortal id={overlayId} active={overlayMounted}>
        <View
          accessibilityViewIsModal={previewVisible}
          pointerEvents={previewVisible ? 'auto' : 'none'}
          style={[
            styles.previewRoot,
            {
              paddingTop: Math.max(insets.top, 20) + 12,
              paddingBottom: Math.max(insets.bottom, 20) + 12,
            },
          ]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.previewBackdrop,
              { opacity: backdropOpacity },
            ]}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={closePreview}
              accessibilityRole="button"
              accessibilityLabel="Close card preview"
            />
          </Animated.View>

          {displayPreviewWallet ? (
            <Animated.View
              style={[
                styles.previewContent,
                {
                  width: previewCardWidth,
                  opacity: backdropOpacity,
                  transform: [{ scale: previewCardScale }],
                },
              ]}
            >
              {/* Top close button */}
              <View style={styles.previewTopBar}>
                <Text style={styles.previewCounterText}>
                  {wallets.length > 1 && previewIndex >= 0
                    ? `${previewIndex + 1} of ${wallets.length}`
                    : 'Card Preview'}
                </Text>
                <TouchableOpacity
                  style={styles.previewCloseCircle}
                  onPress={() => {
                    AppHaptics.light();
                    closePreview();
                  }}
                  activeOpacity={0.78}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close preview"
                >
                  <X size={18} color={Palette.white} />
                </TouchableOpacity>
              </View>

              {/* Full 1:1 Card Visual (tap to open details) */}
              <View style={styles.previewCardShadow}>
                <ScalePressable
                  scaleTo={0.98}
                  activeOpacity={0.95}
                  onPress={openPreviewDetails}
                  accessibilityRole="button"
                  accessibilityLabel={`Open details for ${displayPreviewWallet.name}`}
                  accessibilityHint="Tap to open account details"
                >
                  <WalletCardVisual
                    wallet={displayPreviewWallet}
                    width={previewCardWidth}
                    privacyMode={privacyMode}
                  />
                </ScalePressable>
              </View>

              {/* Action Row: Prev/Next (if multi-card) + Open Details */}
              <View style={styles.previewActionRow}>
                {wallets.length > 1 ? (
                  <TouchableOpacity
                    style={[
                      styles.previewNavBtn,
                      !canStepPrev && styles.previewNavBtnDisabled,
                    ]}
                    disabled={!canStepPrev}
                    onPress={() => {
                      if (!canStepPrev) return;
                      AppHaptics.selection();
                      setPreviewWalletId(wallets[previewIndex - 1].id);
                    }}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Previous card"
                    accessibilityState={{ disabled: !canStepPrev }}
                  >
                    <ChevronLeft size={18} color={Palette.white} />
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={styles.previewOpenBtn}
                  onPress={openPreviewDetails}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`Open details for ${displayPreviewWallet.name}`}
                >
                  <Text style={styles.previewOpenText} numberOfLines={1}>
                    Open Details
                  </Text>
                  <ArrowRight size={15} color={Palette.ink} />
                </TouchableOpacity>

                {wallets.length > 1 ? (
                  <TouchableOpacity
                    style={[
                      styles.previewNavBtn,
                      !canStepNext && styles.previewNavBtnDisabled,
                    ]}
                    disabled={!canStepNext}
                    onPress={() => {
                      if (!canStepNext) return;
                      AppHaptics.selection();
                      setPreviewWalletId(wallets[previewIndex + 1].id);
                    }}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Next card"
                    accessibilityState={{ disabled: !canStepNext }}
                  >
                    <ChevronRight size={18} color={Palette.white} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </Animated.View>
          ) : null}
        </View>
      </OverlayPortal>
    </View>
  );
});

AppleWalletStack.displayName = 'AppleWalletStack';

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    marginBottom: 12,
  },
  cardSlot: {
    borderRadius: 16,
  },
  previewRoot: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  previewBackdrop: {
    backgroundColor: 'rgba(15, 15, 14, 0.76)',
  },
  previewContent: {
    alignItems: 'center',
    gap: 16,
  },
  previewTopBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  previewCounterText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.84)',
  },
  previewCloseCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewCardShadow: {
    borderRadius: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.38,
        shadowRadius: 24,
      },
      android: {
        elevation: 18,
      },
    }),
  },
  previewActionRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewNavBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewNavBtnDisabled: {
    opacity: 0.35,
  },
  previewOpenBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: Palette.white,
  },
  previewOpenText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
  },
});
