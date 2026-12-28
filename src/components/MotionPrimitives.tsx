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
  UIManager,
  View,
  ViewStyle,
} from 'react-native';
import { Palette } from '../theme/tokens';

// Enable LayoutAnimation on Android Old Architecture (no-op on New Architecture)
if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental &&
  !(global as { nativeFabricUIManager?: unknown }).nativeFabricUIManager
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Triggers a smooth, subtle spring layout transition for expand/collapse blocks.
 */
export function triggerSmoothLayout() {
  LayoutAnimation.configureNext({
    duration: 220,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

/**
 * Tactile native-driver spring-scale pressable for cards, tiles, and buttons.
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
  scaleTo = 0.975,
  activeOpacity = 0.92,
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
        Animated.spring(scaleAnim, {
          toValue: 1,
          speed: 26,
          bounciness: 5,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 140,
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
      Animated.spring(scaleAnim, {
        toValue: scaleTo,
        speed: 44,
        bounciness: 0,
        useNativeDriver: true,
      }),
      Animated.timing(opacityAnim, {
        toValue: activeOpacity,
        duration: 70,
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
        Animated.spring(scaleAnim, {
          toValue: 1,
          speed: 26,
          bounciness: 5,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 140,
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
 * Persistent tab screen container with silky native-driver cross-fade & subtle directional glide.
 * Keeps mounted tab scroll state intact while hiding inactive tabs cleanly.
 */
interface AnimatedTabPaneProps {
  active: boolean;
  /** +1 when navigating to a tab on the right, -1 when navigating to a tab on the left */
  direction: number;
  children: React.ReactNode;
}

export const AnimatedTabPane: React.FC<AnimatedTabPaneProps> = ({
  active,
  direction,
  children,
}) => {
  // On lazy first visit (direction !== 0), start slightly offset + transparent so first tab switch also animates smoothly
  const [progress] = useState(() => new Animated.Value(active && direction === 0 ? 1 : 0));
  const [slideOffset] = useState(
    () => new Animated.Value(active && direction !== 0 ? (direction > 0 ? 14 : -14) : 0)
  );
  const [renderVisible, setRenderVisible] = useState<boolean>(active);
  const [prevActive, setPrevActive] = useState<boolean>(active);
  const [transitionDir, setTransitionDir] = useState<number>(direction);
  const [isTransitioning, setIsTransitioning] = useState<boolean>(active && direction !== 0);
  const wasActiveRef = useRef<boolean>(active && direction === 0);

  if (active !== prevActive) {
    setPrevActive(active);
    setTransitionDir(direction);
    setIsTransitioning(true);
    if (active && !renderVisible) {
      setRenderVisible(true);
    }
  }

  useEffect(() => {
    if (active === wasActiveRef.current) return;
    wasActiveRef.current = active;

    progress.stopAnimation();
    slideOffset.stopAnimation();

    let cancelled = false;
    let activeAnim: Animated.CompositeAnimation | null = null;
    let rafId: number | null = null;

    if (active) {
      slideOffset.setValue(transitionDir === 0 ? 0 : transitionDir > 0 ? 14 : -14);
      progress.setValue(0);
      rafId = requestAnimationFrame(() => {
        if (cancelled || !wasActiveRef.current) return;
        activeAnim = Animated.parallel([
          Animated.timing(progress, {
            toValue: 1,
            duration: 215,
            easing: Easing.bezier(0.2, 0.85, 0.25, 1),
            useNativeDriver: true,
          }),
          Animated.timing(slideOffset, {
            toValue: 0,
            duration: 235,
            easing: Easing.bezier(0.2, 0.85, 0.25, 1),
            useNativeDriver: true,
          }),
        ]);
        activeAnim.start(({ finished }) => {
          if (finished && !cancelled && wasActiveRef.current) {
            setIsTransitioning(false);
          }
        });
      });
    } else {
      const exitTargetX = transitionDir === 0 ? 0 : transitionDir > 0 ? -10 : 10;
      rafId = requestAnimationFrame(() => {
        if (cancelled || wasActiveRef.current) return;
        activeAnim = Animated.parallel([
          Animated.timing(progress, {
            toValue: 0,
            duration: 160,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(slideOffset, {
            toValue: exitTargetX,
            duration: 170,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]);
        activeAnim.start(({ finished }) => {
          if (finished && !cancelled && !wasActiveRef.current) {
            setIsTransitioning(false);
            setRenderVisible(false);
          }
        });
      });
    }

    return () => {
      cancelled = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (activeAnim) {
        activeAnim.stop();
      }
    };
  }, [active, transitionDir, progress, slideOffset]);

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      needsOffscreenAlphaCompositing={isTransitioning}
      renderToHardwareTextureAndroid={isTransitioning}
      shouldRasterizeIOS={isTransitioning}
      style={[
        styles.tabPaneBase,
        !renderVisible && styles.tabPaneHidden,
        {
          zIndex: active ? 2 : renderVisible ? 1 : 0,
          opacity: progress,
          transform: [{ translateX: slideOffset }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * Smooth animated horizontal progress bar (0..100%) using GPU-friendly transform.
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
      duration: 320,
      easing: Easing.bezier(0.2, 0.85, 0.25, 1),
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
 * Subtle fade + micro-lift container triggered whenever `transitionKey` changes
 * (ideal for month switches, currency switches, and chart mode toggles).
 */
interface FadeSlideSwitchProps {
  transitionKey: string | number;
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const FadeSlideSwitch: React.FC<FadeSlideSwitchProps> = ({
  transitionKey,
  offsetY = 6,
  duration = 190,
  style,
  children,
}) => {
  const [anim] = useState(() => new Animated.Value(1));
  const prevKeyRef = useRef(transitionKey);

  useEffect(() => {
    if (prevKeyRef.current === transitionKey) return;
    prevKeyRef.current = transitionKey;
    anim.setValue(0);
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration,
      easing: Easing.bezier(0.2, 0.85, 0.25, 1),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [transitionKey, duration, anim]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * Staggered entrance animation (fade + gentle upward glide) for modal sections.
 * Replays smoothly whenever `visible` flips to `true`.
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
  visible,
  index = 0,
  delayStep = 45,
  baseDelay = 40,
  offsetY = 14,
  duration = 260,
  style,
  children,
}) => {
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!visible) {
      anim.stopAnimation();
      anim.setValue(0);
      return;
    }
    anim.setValue(0);
    const delay = Math.max(0, baseDelay + index * delayStep);
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.bezier(0.2, 0.85, 0.25, 1),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [visible, index, delayStep, baseDelay, duration, anim]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

/**
 * Smooth native-driver reveal for inline expanded drawers, edit cards, and sub-panels.
 */
interface AnimatedDisclosureProps {
  offsetY?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const AnimatedDisclosure: React.FC<AnimatedDisclosureProps> = ({
  offsetY = -8,
  duration = 210,
  style,
  children,
}) => {
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    anim.setValue(0);
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration,
      easing: Easing.bezier(0.2, 0.85, 0.25, 1),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [duration, anim]);

  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [offsetY, 0],
  });
  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.985, 1],
  });

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [{ translateY }, { scale }],
        },
      ]}
    >
      {children}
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
});
