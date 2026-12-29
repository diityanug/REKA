import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Keyboard,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronDown } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { AppHaptics } from '../utils/haptics';
import { OverlayPortal, useOverlayLayer } from './OverlayHost';

export interface AnchoredDropdownOption {
  value: string;
  label: string;
  subtitle?: string;
  rightText?: string;
  icon?: React.ReactNode;
  iconBg?: string;
  disabled?: boolean;
}

interface AnchoredDropdownProps {
  value: string;
  options: AnchoredDropdownOption[];
  onSelect: (value: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
  triggerStyle?: StyleProp<ViewStyle>;
  renderTriggerContent?: (
    selected: AnchoredDropdownOption | undefined,
    isOpen: boolean,
    chevronRotate: Animated.AnimatedInterpolation<string>
  ) => React.ReactNode;
  maxHeight?: number;
  minMenuWidth?: number;
  menuRadius?: number;
  /** Tighter row padding & 24px icon box for compact filter pills. */
  compact?: boolean;
  /** Floating rounded popover directly below/above the trigger without flattening pill corners. */
  detached?: boolean;
  /** Display the selected option's rightText (e.g. balance) in the closed trigger. */
  showSelectedRightText?: boolean;
  disabled?: boolean;
}

interface MenuAnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const EDGE_MARGIN = 12;
const FLUSH_MENU_GAP = 0;
const DETACHED_MENU_GAP = 6;
const ESTIMATED_ROW_HEIGHT = 48;

// Calm, relaxed dropdown motion — gentle ease without harsh 1-frame opacity pops
const ENTER_DURATION = 190;
const EXIT_DURATION = 140;
const ENTER_EASING = Easing.out(Easing.cubic);
const EXIT_EASING = Easing.in(Easing.quad);

export const AnchoredDropdown: React.FC<AnchoredDropdownProps> = ({
  value,
  options,
  onSelect,
  placeholder = 'Select an option',
  accessibilityLabel,
  triggerStyle,
  renderTriggerContent,
  maxHeight = 296,
  minMenuWidth = 180,
  menuRadius = 12,
  compact = false,
  detached = false,
  showSelectedRightText = false,
  disabled = false,
}) => {
  const insets = useSafeAreaInsets();
  const triggerRef = useRef<React.ComponentRef<typeof View>>(null);
  const portalRootRef = useRef<React.ComponentRef<typeof View>>(null);

  // Two-phase visibility: `open` drives logical state/BackHandler/interactivity,
  // `mounted` keeps OverlayPortal alive during the smooth exit animation.
  const [open, setOpen] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);
  const [anchor, setAnchor] = useState<MenuAnchorRect | null>(null);
  const [rootFrame, setRootFrame] = useState<MenuAnchorRect | null>(null);
  const [menuAnim] = useState(() => new Animated.Value(0));
  const [chevronAnim] = useState(() => new Animated.Value(0));

  const isMountedRef = useRef<boolean>(true);
  const isOpenRef = useRef<boolean>(false);
  const isPortalMountedRef = useRef<boolean>(false);
  const openAnimStartedRef = useRef<boolean>(false);
  const activeMenuAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const pendingKbSubRef = useRef<{ remove: () => void } | null>(null);
  const pendingOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOpenRafRef = useRef<number | null>(null);

  const clearPendingOpen = useCallback(() => {
    pendingKbSubRef.current?.remove();
    pendingKbSubRef.current = null;
    if (pendingOpenTimerRef.current !== null) {
      clearTimeout(pendingOpenTimerRef.current);
      pendingOpenTimerRef.current = null;
    }
    if (pendingOpenRafRef.current !== null) {
      cancelAnimationFrame(pendingOpenRafRef.current);
      pendingOpenRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isOpenRef.current = false;
      isPortalMountedRef.current = false;
      clearPendingOpen();
      activeMenuAnimRef.current?.stop();
      menuAnim.stopAnimation();
      chevronAnim.stopAnimation();
    };
  }, [menuAnim, chevronAnim, clearPendingOpen]);

  useEffect(() => {
    chevronAnim.stopAnimation();
    Animated.timing(chevronAnim, {
      toValue: open ? 1 : 0,
      duration: open ? ENTER_DURATION : EXIT_DURATION + 15,
      easing: open ? ENTER_EASING : EXIT_EASING,
      useNativeDriver: true,
    }).start();
  }, [open, chevronAnim]);

  const closeMenu = useCallback(() => {
    clearPendingOpen();
    if (!isOpenRef.current) return;
    isOpenRef.current = false;
    openAnimStartedRef.current = false;
    setOpen(false);

    activeMenuAnimRef.current?.stop();
    menuAnim.stopAnimation();

    const exitAnim = Animated.timing(menuAnim, {
      toValue: 0,
      duration: EXIT_DURATION,
      easing: EXIT_EASING,
      useNativeDriver: true,
    });
    activeMenuAnimRef.current = exitAnim;
    exitAnim.start(({ finished }) => {
      if (activeMenuAnimRef.current === exitAnim) {
        activeMenuAnimRef.current = null;
      }
      if (finished && isMountedRef.current && !isOpenRef.current) {
        isPortalMountedRef.current = false;
        setMounted(false);
      }
    });
  }, [menuAnim, clearPendingOpen]);

  const handleBackPress = useCallback(() => {
    closeMenu();
    return true;
  }, [closeMenu]);

  // Render inside OverlayHost (same Activity window as tabs and BottomSheetModal)
  // so Android statusBarTranslucent / Dialog origin mismatches can never shift the menu.
  // Keep layerActive=mounted during exit animation, backActive=open for immediate BackHandler handoff.
  const { overlayId } = useOverlayLayer(mounted, open, handleBackPress);

  const measurePortalRoot = useCallback(() => {
    portalRootRef.current?.measureInWindow(
      (rx: number, ry: number, rw: number, rh: number) => {
        if (!isMountedRef.current) return;
        setRootFrame((prev) => {
          if (
            prev &&
            prev.x === rx &&
            prev.y === ry &&
            prev.width === rw &&
            prev.height === rh
          ) {
            return prev;
          }
          return { x: rx, y: ry, width: rw, height: rh };
        });
      }
    );
    if (isOpenRef.current) {
      triggerRef.current?.measureInWindow(
        (x: number, y: number, width: number, height: number) => {
          if (!isMountedRef.current || !isOpenRef.current) return;
          setAnchor((prev) => {
            if (
              prev &&
              prev.x === x &&
              prev.y === y &&
              prev.width === width &&
              prev.height === height
            ) {
              return prev;
            }
            return { x, y, width, height };
          });
        }
      );
    }
  }, []);

  // Pre-paint enter animation launch once both trigger anchor & portal root frame are ready.
  useLayoutEffect(() => {
    if (!open || !mounted || !anchor || !rootFrame || openAnimStartedRef.current) return;
    openAnimStartedRef.current = true;
    activeMenuAnimRef.current?.stop();

    const enterAnim = Animated.timing(menuAnim, {
      toValue: 1,
      duration: ENTER_DURATION,
      easing: ENTER_EASING,
      useNativeDriver: true,
    });
    activeMenuAnimRef.current = enterAnim;
    enterAnim.start(({ finished }) => {
      if (finished && activeMenuAnimRef.current === enterAnim) {
        activeMenuAnimRef.current = null;
      }
    });
  }, [open, mounted, anchor, rootFrame, menuAnim]);

  const measureAndOpen = useCallback(() => {
    triggerRef.current?.measureInWindow(
      (x: number, y: number, width: number, height: number) => {
        if (!isMountedRef.current) return;
        const alreadyMounted = isPortalMountedRef.current;
        isOpenRef.current = true;
        isPortalMountedRef.current = true;
        openAnimStartedRef.current = false;
        activeMenuAnimRef.current?.stop();
        if (!alreadyMounted) {
          menuAnim.setValue(0);
        }
        setAnchor({ x, y, width, height });
        setMounted(true);
        setOpen(true);
      }
    );
  }, [menuAnim]);

  const openMenu = () => {
    if (disabled || options.length === 0) return;
    if (isOpenRef.current) {
      closeMenu();
      return;
    }
    clearPendingOpen();
    AppHaptics.light();

    // If the software keyboard is open, wait until it settles before measuring
    // trigger coordinates so the dropdown never anchors to stale pre-dismiss bounds.
    const keyboardOpen =
      typeof Keyboard.isVisible === 'function' ? Keyboard.isVisible() : false;
    Keyboard.dismiss();

    if (!keyboardOpen) {
      measureAndOpen();
      return;
    }

    let settled = false;
    const finishOpen = () => {
      if (settled) return;
      settled = true;
      clearPendingOpen();
      if (!isMountedRef.current) return;
      pendingOpenRafRef.current = requestAnimationFrame(() => {
        pendingOpenRafRef.current = null;
        if (isMountedRef.current) {
          measureAndOpen();
        }
      });
    };

    pendingKbSubRef.current = Keyboard.addListener('keyboardDidHide', finishOpen);
    pendingOpenTimerRef.current = setTimeout(finishOpen, 260);
  };

  const selectedOption = options.find((opt) => opt.value === value);

  const menuPosition = (() => {
    if (!anchor || !rootFrame) return null;
    const relX = anchor.x - rootFrame.x;
    const relY = anchor.y - rootFrame.y;
    const availWidth = rootFrame.width;
    const availHeight = rootFrame.height;
    const width = Math.min(Math.max(anchor.width, minMenuWidth), availWidth - EDGE_MARGIN * 2);
    const isFlush = !detached && width <= anchor.width + 2;
    const gap = isFlush ? FLUSH_MENU_GAP : DETACHED_MENU_GAP;
    const left = Math.min(
      Math.max(EDGE_MARGIN, relX),
      availWidth - width - EDGE_MARGIN
    );
    const rowEst = compact ? 42 : ESTIMATED_ROW_HEIGHT;
    const estHeight = Math.min(maxHeight, options.length * rowEst + 4);
    const topSafe = insets.top + EDGE_MARGIN;
    const bottomSafe = insets.bottom + EDGE_MARGIN;
    const spaceBelow = availHeight - (relY + anchor.height) - bottomSafe - gap;
    const spaceAbove = relY - topSafe - gap;
    const openUpward = spaceBelow < Math.min(estHeight, 180) && spaceAbove > spaceBelow;

    if (openUpward) {
      return {
        left,
        width,
        bottom: availHeight - relY + gap,
        maxHeight: Math.max(120, Math.min(maxHeight, spaceAbove)),
        openUpward: true,
        isFlush,
      };
    }

    return {
      left,
      width,
      top: relY + anchor.height + gap,
      maxHeight: Math.max(120, Math.min(maxHeight, spaceBelow)),
      openUpward: false,
      isFlush,
    };
  })();

  const chevronRotate = chevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  // Smooth linear fade matching the calm slide (avoids sharp 1-frame pop)
  const menuOpacity = menuAnim;

  const slideOffset = 5;
  const menuTranslateY = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [menuPosition?.openUpward ? slideOffset : -slideOffset, 0],
    extrapolate: 'clamp',
  });

  const menuScaleDetached = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1],
    extrapolate: 'clamp',
  });

  const menuScaleFlushY = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.97, 1],
    extrapolate: 'clamp',
  });

  const menuScaleFlushX = menuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.995, 1],
    extrapolate: 'clamp',
  });

  const menuTransform = menuPosition?.isFlush
    ? [
        { translateY: menuTranslateY },
        { scaleY: menuScaleFlushY },
        { scaleX: menuScaleFlushX },
      ]
    : [{ translateY: menuTranslateY }, { scale: menuScaleDetached }];

  // Keep flush trigger corners flat throughout the 140ms exit glide so corners never snap mid-fade
  const openTriggerFlushStyle: ViewStyle | undefined =
    mounted && menuPosition && menuPosition.isFlush
      ? menuPosition.openUpward
        ? styles.triggerOpenUpward
        : styles.triggerOpenDownward
      : undefined;

  const portalNode = mounted ? (
    <View
      ref={portalRootRef}
      collapsable={false}
      onLayout={measurePortalRoot}
      pointerEvents={open ? 'auto' : 'none'}
      style={styles.portalRoot}
    >
      <Pressable
        style={styles.backdrop}
        onPress={closeMenu}
        accessibilityLabel="Close dropdown menu"
      >
        {detached ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.backdropDetachedScrim, { opacity: menuAnim }]}
          />
        ) : null}
      </Pressable>

      {menuPosition ? (
        <Animated.View
          style={[
            styles.menuCard,
            detached && styles.menuCardDetached,
            menuPosition.isFlush
              ? menuPosition.openUpward
                ? {
                    borderBottomWidth: 0,
                    borderBottomLeftRadius: 0,
                    borderBottomRightRadius: 0,
                    borderTopLeftRadius: menuRadius,
                    borderTopRightRadius: menuRadius,
                    bottom: menuPosition.bottom,
                  }
                : {
                    borderTopWidth: 0,
                    borderTopLeftRadius: 0,
                    borderTopRightRadius: 0,
                    borderBottomLeftRadius: menuRadius,
                    borderBottomRightRadius: menuRadius,
                    top: menuPosition.top,
                  }
              : {
                  borderRadius: menuRadius,
                  ...(menuPosition.openUpward
                    ? { bottom: menuPosition.bottom }
                    : { top: menuPosition.top }),
                },
            {
              left: menuPosition.left,
              width: menuPosition.width,
              maxHeight: menuPosition.maxHeight,
              opacity: menuOpacity,
              transform: menuTransform,
            },
          ]}
        >
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={
              compact ? styles.menuListContentCompact : styles.menuListContent
            }
          >
            {options.map((opt, idx) => {
              const selected = opt.value === value;
              const isFirst = idx === 0;
              const isLast = idx === options.length - 1;
              const nextIsSelected = !isLast && options[idx + 1]?.value === value;
              const needsSelectedTop = !detached && selected && !isFirst;
              const needsSelectedBottom = !detached && selected && !isLast;

              return (
                <TouchableOpacity
                  key={opt.value}
                  style={[
                    styles.optionRow,
                    compact && styles.optionRowCompact,
                    !isLast &&
                      (detached || (!selected && !nextIsSelected)) &&
                      styles.optionRowBorder,
                    selected && styles.optionRowSelected,
                    needsSelectedTop && styles.optionRowSelectedTop,
                    needsSelectedBottom && styles.optionRowSelectedBottom,
                    opt.disabled && styles.optionRowDisabled,
                  ]}
                  disabled={opt.disabled}
                  onPress={() => {
                    if (opt.disabled) return;
                    AppHaptics.selection();
                    onSelect(opt.value);
                    closeMenu();
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: Boolean(opt.disabled) }}
                >
                  {opt.icon ? (
                    <View
                      style={[
                        styles.optionIconBox,
                        compact && styles.optionIconBoxCompact,
                        opt.iconBg ? { backgroundColor: opt.iconBg } : undefined,
                      ]}
                    >
                      {opt.icon}
                    </View>
                  ) : null}

                  <View style={styles.optionTextCol}>
                    <Text
                      style={[
                        styles.optionLabel,
                        compact && styles.optionLabelCompact,
                        selected && styles.optionLabelSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                    {opt.subtitle ? (
                      <Text style={styles.optionSubtitle} numberOfLines={1}>
                        {opt.subtitle}
                      </Text>
                    ) : null}
                  </View>

                  {opt.rightText ? (
                    <Text
                      style={styles.optionRightText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                    >
                      {opt.rightText}
                    </Text>
                  ) : null}

                  {selected ? (
                    <Check
                      size={compact ? 14 : 16}
                      color={Palette.primary}
                      strokeWidth={2.5}
                    />
                  ) : (
                    <View style={compact ? styles.checkSpacerCompact : styles.checkSpacer} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Animated.View>
      ) : null}
    </View>
  ) : null;

  return (
    <>
      <View ref={triggerRef} collapsable={false}>
        <TouchableOpacity
          style={[
            renderTriggerContent ? undefined : styles.defaultTrigger,
            triggerStyle,
            mounted && !renderTriggerContent && styles.defaultTriggerOpen,
            openTriggerFlushStyle,
          ]}
          onPress={openMenu}
          disabled={disabled}
          activeOpacity={0.78}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel || selectedOption?.label || placeholder}
          accessibilityState={{ expanded: open, disabled }}
        >
          {renderTriggerContent ? (
            renderTriggerContent(selectedOption, open, chevronRotate)
          ) : (
            <>
              <View style={styles.defaultLeft}>
                {selectedOption?.icon ? (
                  <View
                    style={[
                      styles.triggerIconBox,
                      selectedOption.iconBg ? { backgroundColor: selectedOption.iconBg } : undefined,
                    ]}
                  >
                    {selectedOption.icon}
                  </View>
                ) : null}
                <Text
                  style={[
                    styles.defaultLabel,
                    !selectedOption && styles.defaultPlaceholder,
                  ]}
                  numberOfLines={1}
                >
                  {selectedOption ? selectedOption.label : placeholder}
                </Text>
              </View>
              <View style={styles.defaultRight}>
                {showSelectedRightText && selectedOption?.rightText ? (
                  <Text
                    style={styles.defaultRightText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {selectedOption.rightText}
                  </Text>
                ) : null}
                <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                  <ChevronDown size={17} color={open ? Palette.primary : Palette.muted} />
                </Animated.View>
              </View>
            </>
          )}
        </TouchableOpacity>
      </View>

      <OverlayPortal id={overlayId} active={mounted}>
        {portalNode}
      </OverlayPortal>
    </>
  );
};

const styles = StyleSheet.create({
  defaultTrigger: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.canvas,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  defaultTriggerOpen: {
    borderColor: Palette.primary,
    backgroundColor: Palette.white,
  },
  triggerOpenDownward: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderColor: Palette.primary,
  },
  triggerOpenUpward: {
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderColor: Palette.primary,
  },
  defaultLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  triggerIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  defaultLabel: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
    flexShrink: 1,
  },
  defaultPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '400',
  },
  defaultRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: '48%',
  },
  defaultRightText: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  portalRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
  backdropDetachedScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(20, 20, 19, 0.05)',
  },
  menuCard: {
    position: 'absolute',
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.primary,
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
    overflow: 'hidden',
  },
  menuCardDetached: {
    borderColor: Palette.hairline,
    shadowOpacity: 0.12,
    shadowRadius: 14,
  },
  menuListContent: {
    paddingVertical: 0,
  },
  menuListContentCompact: {
    paddingVertical: 3,
  },
  optionRow: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionRowCompact: {
    minHeight: 40,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 9,
  },
  optionRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  optionRowSelected: {
    backgroundColor: Palette.tintExpense,
  },
  optionRowSelectedTop: {
    borderTopWidth: 1,
    borderTopColor: Palette.primary,
  },
  optionRowSelectedBottom: {
    borderBottomWidth: 1,
    borderBottomColor: Palette.primary,
  },
  optionRowDisabled: {
    opacity: 0.42,
  },
  optionIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  optionIconBoxCompact: {
    width: 24,
    height: 24,
    borderRadius: 7,
  },
  optionTextCol: {
    flex: 1,
    minWidth: 0,
  },
  optionLabel: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  optionLabelCompact: {
    fontSize: 13,
    lineHeight: 17,
  },
  optionLabelSelected: {
    color: Palette.primary,
    fontWeight: '700',
  },
  optionSubtitle: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  optionRightText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.ink,
    maxWidth: 108,
    textAlign: 'right',
    flexShrink: 0,
  },
  checkSpacer: {
    width: 16,
    flexShrink: 0,
  },
  checkSpacerCompact: {
    width: 14,
    flexShrink: 0,
  },
});
