import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutAnimation,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { Palette } from '../theme/tokens';

/**
 * Triggers a gentle, non-flashing layout adjustment on iOS.
 * On Android (New Architecture / Fabric), LayoutAnimation create/delete opacity
 * causes sibling views and ScrollViews to blink, so it is safely bypassed there.
 */
export function triggerSmoothLayout() {
  if (Platform.OS !== 'ios') return;
  LayoutAnimation.configureNext({
    duration: 180,
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
  });
}

/**
 * Calm, non-bouncy native-driver pressable for cards, tiles, and buttons.
 */
interface ScalePressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  activeOpacity?: number;
  pressDelay?: number;
  children: React.ReactNode;
}

export const ScalePressable: React.FC<ScalePressableProps> = ({
  style,
  contentStyle,
  scaleTo = 0.985,
  activeOpacity = 0.94,
  pressDelay = 50,
  disabled,
  onPressIn,
  onPressOut,
  children,
  ...rest
}) => {
  const [scaleAnim] = useState(() => new Animated.Value(1));
  const [opacityAnim] = useState(() => new Animated.Value(1));
  const pressDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didShrinkRef = useRef<boolean>(false);

  const resetPressVisuals = useCallback(() => {
    if (pressDelayTimerRef.current) {
      clearTimeout(pressDelayTimerRef.current);
      pressDelayTimerRef.current = null;
    }
    if (didShrinkRef.current) {
      didShrinkRef.current = false;
      scaleAnim.stopAnimation();
      opacityAnim.stopAnimation();
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [scaleAnim, opacityAnim]);

  useEffect(() => {
    if (disabled) {
      resetPressVisuals();
    }
  }, [disabled, resetPressVisuals]);

  useEffect(() => {
    return () => {
      if (pressDelayTimerRef.current) {
        clearTimeout(pressDelayTimerRef.current);
      }
      scaleAnim.stopAnimation();
      opacityAnim.stopAnimation();
    };
  }, [scaleAnim, opacityAnim]);

  const triggerShrink = () => {
    didShrinkRef.current = true;
    scaleAnim.stopAnimation();
    opacityAnim.stopAnimation();
    Animated.parallel([
      Animated.timing(scaleAnim, {
        toValue: scaleTo,
        duration: 90,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: activeOpacity,
        duration: 90,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handlePressIn: PressableProps['onPressIn'] = (e) => {
    if (pressDelayTimerRef.current) {
      clearTimeout(pressDelayTimerRef.current);
      pressDelayTimerRef.current = null;
    }
    if (pressDelay <= 0) {
      triggerShrink();
    } else {
      // Small press-intent delay prevents scroll gestures from accidentally shrinking cards
      pressDelayTimerRef.current = setTimeout(triggerShrink, pressDelay);
    }
    onPressIn?.(e);
  };

  const handlePressOut: PressableProps['onPressOut'] = (e) => {
    if (pressDelayTimerRef.current) {
      clearTimeout(pressDelayTimerRef.current);
      pressDelayTimerRef.current = null;
    }
    if (didShrinkRef.current) {
      didShrinkRef.current = false;
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }
    onPressOut?.(e);
  };

  return (
    <Pressable
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={style}
      {...rest}
    >
      <Animated.View
        style={[
          contentStyle,
          {
            opacity: opacityAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
};

/**
 * Persistent tab screen container with calm, zero-flash cross-dissolve.
 * The outgoing tab stays fully opaque underneath while the incoming tab gently
 * fades in on top, guaranteeing zero brightness dip, zero blank frame, and no
 * Android hardware-layer allocation flicker.
 */
interface AnimatedTabPaneProps {
  active: boolean;
  /** Retained for call-site compatibility (+1 right, -1 left, 0 initial). */
  direction: number;
  children: React.ReactNode;
}

const TAB_FADE_MS = 180;

export const AnimatedTabPane: React.FC<AnimatedTabPaneProps> = ({
  active,
  direction,
  children,
}) => {
  const [progress] = useState(() => new Animated.Value(active && direction === 0 ? 1 : 0));
  const [renderVisible, setRenderVisible] = useState<boolean>(active);
  const [prevActive, setPrevActive] = useState<boolean>(active);
  const wasActiveRef = useRef<boolean>(active && direction === 0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (active !== prevActive) {
    setPrevActive(active);
    if (active && !renderVisible) {
      setRenderVisible(true);
    }
  }

  useEffect(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    if (active === wasActiveRef.current) return;
    wasActiveRef.current = active;

    progress.stopAnimation();

    if (active) {
      const enterAnim = Animated.timing(progress, {
        toValue: 1,
        duration: TAB_FADE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      });
      enterAnim.start();
      return () => {
        enterAnim.stop();
      };
    }

    // Keep the outgoing tab solid underneath while the incoming tab fades in on top,
    // then quietly hide and reset progress to 0 offscreen.
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      if (!wasActiveRef.current) {
        setRenderVisible(false);
        progress.setValue(0);
      }
    }, TAB_FADE_MS + 24);

    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    };
  }, [active, progress]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
      }
      progress.stopAnimation();
    };
  }, [progress]);

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[
        styles.tabPaneBase,
        !renderVisible && styles.tabPaneHidden,
        {
          zIndex: active ? 2 : renderVisible ? 1 : 0,
          opacity: progress,
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * Smooth animated horizontal progress bar (0..100%).
 */
interface AnimatedProgressBarProps {
  percentage: number;
  fillColor: string;
  trackColor?: string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const AnimatedProgressBar: React.FC<AnimatedProgressBarProps> = ({
  percentage,
  fillColor,
  trackColor = '#EFE9DE',
  height = 8,
  borderRadius = 4,
  style,
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percentage) ? percentage : 0));
  const [animWidth] = useState(() => new Animated.Value(clamped));

  useEffect(() => {
    const animation = Animated.timing(animWidth, {
      toValue: clamped,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [clamped, animWidth]);

  const widthInterpolated = animWidth.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      style={[
        styles.progressTrack,
        { backgroundColor: trackColor, height, borderRadius },
        style,
      ]}
    >
      <Animated.View
        style={[
          styles.progressFill,
          {
            width: widthInterpolated,
            backgroundColor: fillColor,
            borderRadius,
          },
        ]}
      />
    </View>
  );
};

/**
 * Stable zero-flash container for chart and mode switches (avoids opacity-0 blink).
 */
interface FadeSlideSwitchProps {
  transitionKey: string | number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const FadeSlideSwitch: React.FC<FadeSlideSwitchProps> = ({
  style,
  children,
}) => {
  return <View style={style}>{children}</View>;
};

/**
 * Calm immediate container for modal sections (avoids delayed blank-then-pop reveal
 * inside sheets that already have their own slide entrance).
 */
interface StaggeredRevealProps {
  visible: boolean;
  index?: number;
  delayStep?: number;
  baseDelay?: number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const StaggeredReveal: React.FC<StaggeredRevealProps> = ({
  style,
  children,
}) => {
  return <View style={style}>{children}</View>;
};

/**
 * Gentle native-driver reveal for newly mounted inline drawers and sub-panels.
 * Starts softly visible (0.35 -> 1) without scale distortion or opacity-0 flashes.
 */
interface AnimatedDisclosureProps {
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const AnimatedDisclosure: React.FC<AnimatedDisclosureProps> = ({
  offsetY = -3,
  duration = 160,
  style,
  children,
}) => {
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [duration, anim]);

  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 1],
  });
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * Calm native-driver 180-degree rotating chevron for disclosures & dropdown toggles.
 */
interface AnimatedChevronProps {
  open: boolean;
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const AnimatedChevron: React.FC<AnimatedChevronProps> = ({
  open,
  size = 16,
  color = Palette.muted,
  strokeWidth = 2,
}) => {
  const [anim] = useState(() => new Animated.Value(open ? 1 : 0));

  useEffect(() => {
    anim.stopAnimation();
    Animated.timing(anim, {
      toValue: open ? 1 : 0,
      duration: 190,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    return () => {
      anim.stopAnimation();
    };
  }, [open, anim]);

  const rotate = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <Animated.View style={{ transform: [{ rotate }] }}>
      <ChevronDown size={size} color={color} strokeWidth={strokeWidth} />
    </Animated.View>
  );
};

/**
 * Smooth height + opacity accordion drawer for inline row expansions (e.g. Pocket actions).
 * Glides smoothly on BOTH open and close across Android & iOS without opacity-pop or snap-unmount flashes.
 */
interface CollapsibleDrawerProps {
  open: boolean;
  estimatedHeight?: number;
  durationOpen?: number;
  durationClose?: number;
  children: React.ReactNode;
}

export const CollapsibleDrawer: React.FC<CollapsibleDrawerProps> = ({
  open,
  estimatedHeight = 56,
  durationOpen = 200,
  durationClose = 165,
  children,
}) => {
  const [shouldRender, setShouldRender] = useState<boolean>(open);
  const [measuredHeight, setMeasuredHeight] = useState<number>(estimatedHeight);
  const [progress] = useState(() => new Animated.Value(open ? 1 : 0));
  const openRef = useRef<boolean>(open);
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  if (open && !shouldRender) {
    setShouldRender(true);
  }

  useEffect(() => {
    openRef.current = open;
    activeAnimRef.current?.stop();
    const anim = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? durationOpen : durationClose,
      easing: open ? Easing.out(Easing.cubic) : Easing.inOut(Easing.cubic),
      useNativeDriver: false,
    });
    activeAnimRef.current = anim;
    anim.start(({ finished }) => {
      if (activeAnimRef.current === anim) {
        activeAnimRef.current = null;
      }
      if (finished && !openRef.current) {
        setShouldRender(false);
      }
    });
    return () => {
      anim.stop();
    };
  }, [open, durationOpen, durationClose, progress]);

  useEffect(() => {
    return () => {
      activeAnimRef.current?.stop();
      progress.stopAnimation();
    };
  }, [progress]);

  if (!shouldRender) return null;

  const height = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, measuredHeight],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.35, 1],
    outputRange: [0, 0.72, 1],
  });

  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={[styles.collapsibleOuter, { height, opacity }]}
    >
      <View
        style={styles.collapsibleInner}
        onLayout={(e) => {
          const nextH = Math.ceil(e.nativeEvent.layout.height);
          if (nextH > 0 && Math.abs(nextH - measuredHeight) > 1) {
            setMeasuredHeight(nextH);
          }
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  tabPaneBase: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: Palette.canvas,
  },
  tabPaneHidden: {
    opacity: 0,
  },
  progressTrack: {
    width: '100%',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
  },
  collapsibleOuter: {
    overflow: 'hidden',
  },
  collapsibleInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
});
