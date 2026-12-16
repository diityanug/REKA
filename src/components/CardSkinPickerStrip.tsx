import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Palette, Typography } from '../theme/tokens';
import { CardSkinConfig, PICKER_CARD_SKINS, resolveCardSkin } from '../constants/cardSkins';
import { AppHaptics } from '../utils/haptics';

interface CardSkinPickerStripProps {
  selectedSkin: string;
  accountName: string;
  accountType: string;
  onSelectSkin: (skinId: string) => void;
}

type SkinFilterKey = 'all' | 'bank' | 'ewallet' | 'emoney' | 'other';

function defaultFilterForAccountType(accountType: string): SkinFilterKey {
  const lower = (accountType || '').trim().toLowerCase();
  if (lower === 'e-wallet' || lower === 'ewallet') return 'ewallet';
  if (lower === 'e-money' || lower === 'emoney') return 'emoney';
  if (lower === 'cash' || lower === 'investment' || lower === 'credit card' || lower === 'creditcard') {
    return 'other';
  }
  return 'bank';
}

const FILTER_TABS: { key: SkinFilterKey; label: string }[] = [
  { key: 'bank', label: 'Banks' },
  { key: 'ewallet', label: 'E-Wallet' },
  { key: 'emoney', label: 'E-Money' },
  { key: 'other', label: 'More' },
  { key: 'all', label: 'All' },
];

export const CardSkinPickerStrip: React.FC<CardSkinPickerStripProps> = ({
  selectedSkin,
  accountName,
  accountType,
  onSelectSkin,
}) => {
  const autoResolved = resolveCardSkin({ name: accountName, type: accountType });
  const isAuto = !selectedSkin;
  const defaultGroup = defaultFilterForAccountType(accountType);
  const [prevDefaultGroup, setPrevDefaultGroup] = useState<SkinFilterKey>(defaultGroup);
  const [activeGroup, setActiveGroup] = useState<SkinFilterKey>(defaultGroup);

  if (prevDefaultGroup !== defaultGroup) {
    setPrevDefaultGroup(defaultGroup);
    setActiveGroup(defaultGroup);
  }

  const filteredSkins = useMemo<CardSkinConfig[]>(() => {
    if (activeGroup === 'all') return PICKER_CARD_SKINS;
    if (activeGroup === 'other') {
      return PICKER_CARD_SKINS.filter(
        (s) => s.group === 'investment' || s.group === 'cash' || s.group === 'other'
      );
    }
    return PICKER_CARD_SKINS.filter((s) => s.group === activeGroup);
  }, [activeGroup]);

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterTabsRow}
      >
        {FILTER_TABS.map((tab) => {
          const isTabActive = activeGroup === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.filterTab, isTabActive && styles.filterTabActive]}
              onPress={() => {
                AppHaptics.selection();
                setActiveGroup(tab.key);
              }}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel={`Filter card designs ${tab.label}`}
              accessibilityState={{ selected: isTabActive }}
            >
              <Text style={[styles.filterTabText, isTabActive && styles.filterTabTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <TouchableOpacity
          style={[styles.chip, isAuto && styles.chipActive]}
          onPress={() => {
            AppHaptics.selection();
            onSelectSkin('');
          }}
          activeOpacity={0.78}
          accessibilityRole="button"
          accessibilityLabel={`Auto match card style (${autoResolved.label})`}
          accessibilityState={{ selected: isAuto }}
        >
          <View
            style={[
              styles.swatch,
              {
                backgroundColor: autoResolved.gradient[0],
                borderColor: 'rgba(15,23,42,0.22)',
              },
            ]}
          >
            <View style={[styles.swatchAccent, { backgroundColor: autoResolved.accentColor }]} />
          </View>
          <Text style={[styles.chipText, isAuto && styles.chipTextActive]} numberOfLines={1}>
            Auto · {autoResolved.label}
          </Text>
        </TouchableOpacity>

        {filteredSkins.map((skin) => {
          const active = selectedSkin === skin.id;
          return (
            <TouchableOpacity
              key={skin.id}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                AppHaptics.selection();
                onSelectSkin(skin.id);
              }}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel={`Card style ${skin.label}`}
              accessibilityState={{ selected: active }}
            >
              <View
                style={[
                  styles.swatch,
                  {
                    backgroundColor: skin.gradient[0],
                    borderColor: 'rgba(15,23,42,0.22)',
                  },
                ]}
              >
                <View style={[styles.swatchAccent, { backgroundColor: skin.accentColor }]} />
              </View>
              <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                {skin.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 2,
    gap: 8,
  },
  filterTabsRow: {
    gap: 6,
    paddingVertical: 1,
  },
  filterTab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  filterTabActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  filterTabText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
  },
  filterTabTextActive: {
    color: Palette.white,
    fontWeight: '700',
  },
  scrollContent: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
  },
  chipActive: {
    borderWidth: 2,
    borderColor: Palette.primary,
    backgroundColor: Palette.tintExpense,
    paddingHorizontal: 11.5,
    paddingVertical: 9.5,
  },
  swatch: {
    width: 24,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  swatchAccent: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 11,
    height: 11,
    borderRadius: 6,
    opacity: 0.9,
  },
  chipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  chipTextActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
});
