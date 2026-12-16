import React from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { PICKER_CARD_SKINS, resolveCardSkin } from '../constants/cardSkins';
import { AppHaptics } from '../utils/haptics';

interface CardSkinPickerStripProps {
  selectedSkin: string;
  accountName: string;
  accountType: string;
  onSelectSkin: (skinId: string) => void;
}

export const CardSkinPickerStrip: React.FC<CardSkinPickerStripProps> = ({
  selectedSkin,
  accountName,
  accountType,
  onSelectSkin,
}) => {
  const autoResolved = resolveCardSkin({ name: accountName, type: accountType });
  const isAuto = !selectedSkin;

  return (
    <View style={styles.wrap}>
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
                borderColor: 'rgba(15,23,42,0.18)',
              },
            ]}
          >
            <View style={[styles.swatchAccent, { backgroundColor: autoResolved.accentColor }]} />
          </View>
          <Text style={[styles.chipText, isAuto && styles.chipTextActive]} numberOfLines={1}>
            Auto · {autoResolved.label}
          </Text>
          {isAuto ? <Check size={13} color={Palette.primary} strokeWidth={2.5} /> : null}
        </TouchableOpacity>

        {PICKER_CARD_SKINS.map((skin) => {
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
                    borderColor: 'rgba(15,23,42,0.18)',
                  },
                ]}
              >
                <View style={[styles.swatchAccent, { backgroundColor: skin.accentColor }]} />
              </View>
              <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>
                {skin.label}
              </Text>
              {active ? <Check size={13} color={Palette.primary} strokeWidth={2.5} /> : null}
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
    borderColor: Palette.primary,
    backgroundColor: Palette.tintExpense,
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
