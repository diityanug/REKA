import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  ArrowLeftRight,
  Camera,
  Image as ImageIcon,
  FileText,
  ChevronRight,
  X,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';

interface TransactionActionSheetProps {
  visible: boolean;
  scanning?: boolean;
  onManualEntry: () => void;
  onTransfer: () => void;
  onScanReceipt: () => void;
  onPickFromGallery: () => void;
  onImportStatement?: () => void;
  onCheckEmoney?: () => void;
  onClose: () => void;
}

export const TransactionActionSheet: React.FC<TransactionActionSheetProps> = ({
  visible,
  scanning = false,
  onManualEntry,
  onTransfer,
  onScanReceipt,
  onPickFromGallery,
  onImportStatement,
  onCheckEmoney,
  onClose,
}) => {
  const insets = useSafeAreaInsets();

  const actions = [
    {
      key: 'manual',
      label: 'Manual Entry',
      subtitle: 'Income or expense',
      Icon: Plus,
      iconBg: Palette.tintExpense,
      iconColor: Palette.primary,
      disabled: false,
      onPress: onManualEntry,
    },
    {
      key: 'transfer',
      label: 'Transfer',
      subtitle: 'Between accounts or pockets',
      Icon: ArrowLeftRight,
      iconBg: Palette.tintInfo,
      iconColor: '#1D4ED8',
      disabled: false,
      onPress: onTransfer,
    },
    {
      key: 'scan',
      label: 'Scan Receipt',
      subtitle: 'Take a photo with camera',
      Icon: Camera,
      iconBg: Palette.tintIncome,
      iconColor: Palette.accentTeal,
      disabled: scanning,
      onPress: onScanReceipt,
    },
    {
      key: 'gallery',
      label: 'Upload Receipt',
      subtitle: 'Choose image from gallery',
      Icon: ImageIcon,
      iconBg: Palette.tintWarning,
      iconColor: Palette.accentAmber,
      disabled: scanning,
      onPress: onPickFromGallery,
    },
    ...(onImportStatement
      ? [
          {
            key: 'statement',
            label: 'Import e-Statement',
            subtitle: 'Bank PDF or CSV file',
            Icon: FileText,
            iconBg: Palette.surfaceSoft,
            iconColor: Palette.ink,
            disabled: scanning,
            onPress: onImportStatement,
          },
        ]
      : []),
    ...(onCheckEmoney
      ? [
          {
            key: 'emoney_nfc',
            label: 'Check E-Money Card',
            subtitle: 'Tap NFC card to view balance',
            Icon: ContactlessCardIcon,
            iconBg: Palette.tintInfo,
            iconColor: '#0284C7',
            disabled: false,
            onPress: onCheckEmoney,
          },
        ]
      : []),
  ];

  const handleAction = (cb: () => void, disabled: boolean) => {
    if (disabled) return;
    AppHaptics.light();
    onClose();
    cb();
  };

  return (
    <BottomSheetModal visible={visible} onClose={onClose}>
      <View style={styles.header}>
        <View
          style={styles.dragHandle}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <View style={styles.titleRow}>
          <Text style={styles.title}>Transaction</Text>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => {
              AppHaptics.light();
              onClose();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Close transaction menu"
          >
            <X size={16} color={Palette.muted} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.listWrap, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.listCard}>
          {actions.map((item, idx) => {
            const isLast = idx === actions.length - 1;
            const { Icon } = item;
            return (
              <TouchableOpacity
                key={item.key}
                style={[
                  styles.actionRow,
                  !isLast && styles.actionRowBorder,
                  item.disabled && styles.actionRowDisabled,
                ]}
                onPress={() => handleAction(item.onPress, item.disabled)}
                disabled={item.disabled}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ disabled: item.disabled }}
              >
                <View style={[styles.iconBox, { backgroundColor: item.iconBg }]}>
                  <Icon size={18} color={item.iconColor} strokeWidth={2.1} />
                </View>
                <View style={styles.textCol}>
                  <Text style={styles.rowTitle}>{item.label}</Text>
                  <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
                </View>
                <ChevronRight size={16} color={Palette.mutedSoft} />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  dragHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
    marginBottom: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    ...Typography.heading,
    fontSize: 19,
    color: Palette.ink,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listWrap: {
    paddingHorizontal: 20,
  },
  listCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  actionRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  actionRowDisabled: {
    opacity: 0.45,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  rowSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 2,
  },
});
