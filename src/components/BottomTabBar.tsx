import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Animated, Easing, StyleSheet } from 'react-native';
import { BarChart3, Home, Briefcase, ArrowLeftRight } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { TabType } from '../types';
import { AppHaptics } from '../utils/haptics';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';

interface NavTabItemProps {
  label: string;
  active: boolean;
  onPress: () => void;
  renderIcon: (color: string) => React.ReactNode;
}

const AnimatedNavTabItem: React.FC<NavTabItemProps> = React.memo(({
  label,
  active,
  onPress,
  renderIcon,
}) => {
  const [pressScale] = useState(() => new Animated.Value(1));
  const [activeAnim] = useState(() => new Animated.Value(active ? 1 : 0));

  useEffect(() => {
    Animated.timing(activeAnim, {
      toValue: active ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [active, activeAnim]);

  useEffect(() => {
    return () => {
      pressScale.stopAnimation();
      activeAnim.stopAnimation();
    };
  }, [pressScale, activeAnim]);

  const iconScale = activeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.03],
  });

  const pillScale = activeAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.9, 1],
  });

  return (
    <Pressable
      style={styles.navTabItem}
      onPressIn={() => {
        Animated.timing(pressScale, {
          toValue: 0.95,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
      }}
      onPressOut={() => {
        Animated.timing(pressScale, {
          toValue: 1,
          duration: 130,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
      }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      <Animated.View
        style={[
          styles.navTabInner,
          { transform: [{ scale: pressScale }] },
        ]}
      >
        <View style={styles.iconHolder}>
          <Animated.View
            style={[
              styles.activeIconPill,
              {
                opacity: activeAnim,
                transform: [{ scale: pillScale }],
              },
            ]}
          />
          <Animated.View style={{ transform: [{ scale: iconScale }] }}>
            {renderIcon(active ? Palette.primary : Palette.muted)}
          </Animated.View>
        </View>
        <Text
          style={[
            styles.navTabLabel,
            active && styles.navTabLabelActive,
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
});

AnimatedNavTabItem.displayName = 'AnimatedNavTabItem';

interface BottomTabBarProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onOpenTransactionSheet: () => void;
  hideTransactionButton?: boolean;
  bottomInset: number;
}

export const BottomTabBar = React.memo<BottomTabBarProps>(({
  activeTab,
  onSelectTab,
  onOpenTransactionSheet,
  hideTransactionButton = false,
  bottomInset,
}) => {
  const keyboardHeight = useKeyboardHeight();
  const [fabScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    return () => {
      fabScale.stopAnimation();
    };
  }, [fabScale]);

  // Prevent Android adjustResize from pushing the floating nav bar up over inputs/results
  if (keyboardHeight > 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.navBarWrapper, { paddingBottom: Math.max(bottomInset, 16) }]}
    >
      {/* Floating Transaction Action Button (icon-only, REKA terracotta accent) */}
      {!hideTransactionButton ? (
        <View pointerEvents="box-none" style={styles.floatingActionRow}>
          <Pressable
            onPressIn={() => {
              Animated.timing(fabScale, {
                toValue: 0.95,
                duration: 90,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }).start();
            }}
            onPressOut={() => {
              Animated.timing(fabScale, {
                toValue: 1,
                duration: 130,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }).start();
            }}
            onPress={() => {
              AppHaptics.light();
              onOpenTransactionSheet();
            }}
            accessibilityRole="button"
            accessibilityLabel="New transaction"
          >
            <Animated.View
              style={[
                styles.transactionFab,
                { transform: [{ scale: fabScale }] },
              ]}
            >
              <ArrowLeftRight size={22} color={Palette.white} strokeWidth={2.3} />
            </Animated.View>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.navBar}>
        <AnimatedNavTabItem
          label="Tracker"
          active={activeTab === 'tracker'}
          onPress={() => {
            AppHaptics.selection();
            onSelectTab('tracker');
          }}
          renderIcon={(color) => <BarChart3 size={21} color={color} />}
        />

        <AnimatedNavTabItem
          label="Home"
          active={activeTab === 'home'}
          onPress={() => {
            AppHaptics.selection();
            onSelectTab('home');
          }}
          renderIcon={(color) => <Home size={21} color={color} />}
        />

        <AnimatedNavTabItem
          label="Portfolio"
          active={activeTab === 'portfolio'}
          onPress={() => {
            AppHaptics.selection();
            onSelectTab('portfolio');
          }}
          renderIcon={(color) => <Briefcase size={21} color={color} />}
        />
      </View>
    </View>
  );
});

BottomTabBar.displayName = 'BottomTabBar';

const styles = StyleSheet.create({
  navBarWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 50,
    paddingHorizontal: 20,
    backgroundColor: 'transparent',
  },
  floatingActionRow: {
    alignItems: 'flex-end',
    marginBottom: 12,
  },
  transactionFab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    shadowColor: Palette.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 6,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: Palette.white,
    borderRadius: 28,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Palette.hairline,
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 8,
  },
  navTabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
  },
  iconHolder: {
    width: 48,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  activeIconPill: {
    position: 'absolute',
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: Palette.tintExpense,
  },
  navTabLabel: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 2,
  },
  navTabLabelActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
});
