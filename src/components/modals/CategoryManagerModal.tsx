import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { Plus, Check, Trash2, Pencil } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { Category, TransactionType, filterSelectableCategories } from '../../types';
import { AppHaptics } from '../../utils/haptics';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { CategoryIcon, AVAILABLE_ICONS, CATEGORY_ICON_GROUPS } from '../CategoryIcon';
import { BottomSheetModal } from '../BottomSheetModal';

interface CategoryManagerModalProps {
  visible: boolean;
  categories: Category[];
  activeType: TransactionType;
  showAddForm: boolean;
  newCatName: string;
  newCatIcon: string;
  onChangeActiveType: (type: TransactionType) => void;
  onToggleAddForm: (show: boolean) => void;
  onChangeName: (name: string) => void;
  onChangeIcon: (icon: string) => void;
  onCreateCategory: () => void | Promise<void>;
  onUpdateCategory?: (params: {
    id: string;
    icon: string;
    name?: string;
  }) => Promise<boolean>;
  onSelectCategory: (cat: Category) => void;
  onDeleteCategory: (id: string, name: string) => void;
  onClose: () => void;
}

function defaultGroupKeyForCategory(name: string): string {
  const n = name.trim().toLowerCase();
  if (
    n.includes('transport') ||
    n.includes('vehicle') ||
    n.includes('fuel') ||
    n.includes('travel') ||
    n.includes('commute') ||
    n.includes('ojol') ||
    n.includes('train') ||
    n.includes('kereta') ||
    n.includes('motor') ||
    n.includes('bus')
  ) {
    return 'traffic';
  }
  if (
    n.includes('bill') ||
    n.includes('utilit') ||
    n.includes('subscri') ||
    n.includes('electric') ||
    n.includes('water') ||
    n.includes('internet') ||
    n.includes('tax') ||
    n.includes('insurance')
  ) {
    return 'utilities';
  }
  if (n.includes('food') || n.includes('dining') || n.includes('coffee') || n.includes('snack')) {
    return 'food';
  }
  if (n.includes('shop')) return 'shopping';
  if (n.includes('housing') || n.includes('kpr') || n.includes('rent')) return 'kpr';
  if (n.includes('health') || n.includes('medical') || n.includes('fitness') || n.includes('gym')) {
    return 'medical';
  }
  if (n.includes('personal')) return 'personal';
  if (n.includes('family') || n.includes('charity')) return 'family';
  if (n.includes('entertain')) return 'entertainment';
  if (n.includes('educat')) return 'education';
  if (n.includes('pet')) return 'pet';
  if (n.includes('saving') || n.includes('invest')) return 'savings';
  if (
    n.includes('salary') ||
    n.includes('bonus') ||
    n.includes('interest') ||
    n.includes('allowance') ||
    n.includes('freelance') ||
    n.includes('business') ||
    n.includes('gift')
  ) {
    return 'income';
  }
  return 'all';
}

interface CategoryIconGridPickerProps {
  selectedGroupKey: string;
  onSelectGroupKey: (key: string) => void;
  selectedIcon: string;
  onSelectIcon: (icon: string) => void;
  activeTint: string;
  required?: boolean;
  compact?: boolean;
}

const ICON_COLUMNS = 6;
const ICON_MIN_GAP = 8;

const CategoryIconGridPicker: React.FC<CategoryIconGridPickerProps> = ({
  selectedGroupKey,
  onSelectGroupKey,
  selectedIcon,
  onSelectIcon,
  activeTint,
  required = false,
  compact = false,
}) => {
  const { width: screenWidth } = useWindowDimensions();
  const [gridWidth, setGridWidth] = React.useState<number>(() =>
    Math.max(screenWidth - (compact ? 64 : 44) - 20, 220)
  );

  const displayedIcons = React.useMemo(() => {
    if (selectedGroupKey === 'all') return AVAILABLE_ICONS;
    const group = CATEGORY_ICON_GROUPS.find((g) => g.key === selectedGroupKey);
    return group ? group.icons : AVAILABLE_ICONS;
  }, [selectedGroupKey]);

  const iconRows = React.useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < displayedIcons.length; i += ICON_COLUMNS) {
      rows.push(displayedIcons.slice(i, i + ICON_COLUMNS));
    }
    return rows;
  }, [displayedIcons]);

  const cellWidth = React.useMemo(() => {
    const baseW = Math.max(gridWidth, 220);
    return Math.max(
      Math.floor((baseW - (ICON_COLUMNS - 1) * ICON_MIN_GAP) / ICON_COLUMNS),
      32
    );
  }, [gridWidth]);

  return (
    <>
      <Text style={[styles.inputLabel, { marginTop: compact ? 8 : 14 }]}>
        Select Icon Category
      </Text>
      <ScrollView
        horizontal={true}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.groupChipsRow}
      >
        <TouchableOpacity
          style={[
            styles.groupChip,
            selectedGroupKey === 'all' && [
              styles.groupChipActive,
              { backgroundColor: activeTint, borderColor: activeTint },
            ],
          ]}
          onPress={() => {
            AppHaptics.selection();
            onSelectGroupKey('all');
          }}
        >
          <Text
            style={[
              styles.groupChipText,
              selectedGroupKey === 'all' && styles.groupChipTextActive,
            ]}
          >
            All
          </Text>
        </TouchableOpacity>
        {CATEGORY_ICON_GROUPS.map((grp) => {
          const isGrpActive = selectedGroupKey === grp.key;
          return (
            <TouchableOpacity
              key={grp.key}
              style={[
                styles.groupChip,
                isGrpActive && [
                  styles.groupChipActive,
                  { backgroundColor: activeTint, borderColor: activeTint },
                ],
              ]}
              onPress={() => {
                AppHaptics.selection();
                onSelectGroupKey(grp.key);
              }}
            >
              <Text
                style={[
                  styles.groupChipText,
                  isGrpActive && styles.groupChipTextActive,
                ]}
              >
                {grp.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={[styles.inputLabel, { marginTop: 10 }]}>
        Choose Icon {required ? <Text style={styles.requiredStar}>*</Text> : null}
      </Text>
      <View
        style={[styles.iconScrollBox, compact && { height: 210 }]}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width - 20);
          if (w > 0 && Math.abs(w - gridWidth) > 1) {
            setGridWidth(w);
          }
        }}
      >
        <ScrollView
          style={styles.iconScrollView}
          contentContainerStyle={styles.iconGridContent}
          nestedScrollEnabled={true}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {iconRows.map((row, rowIndex) => (
            <View key={`row-${rowIndex}`} style={styles.iconRow}>
              {row.map((ic) => {
                const active = selectedIcon === ic;
                return (
                  <TouchableOpacity
                    key={ic}
                    style={[
                      styles.iconCell,
                      { width: cellWidth, height: cellWidth },
                      active && {
                        backgroundColor: activeTint,
                        borderColor: activeTint,
                      },
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      onSelectIcon(ic);
                    }}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={ic}
                    accessibilityState={{ selected: active }}
                  >
                    <CategoryIcon
                      name={ic}
                      size={Math.min(22, Math.floor(cellWidth * 0.48))}
                      color={active ? Palette.white : Palette.body}
                    />
                  </TouchableOpacity>
                );
              })}
              {row.length < ICON_COLUMNS &&
                Array.from({ length: ICON_COLUMNS - row.length }).map((_, i) => (
                  <View
                    key={`placeholder-${i}`}
                    style={{ width: cellWidth, height: cellWidth }}
                  />
                ))}
            </View>
          ))}
        </ScrollView>
      </View>
    </>
  );
};

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  visible,
  categories,
  activeType,
  showAddForm,
  newCatName,
  newCatIcon,
  onChangeActiveType,
  onToggleAddForm,
  onChangeName,
  onChangeIcon,
  onCreateCategory,
  onUpdateCategory,
  onSelectCategory,
  onDeleteCategory,
  onClose,
}) => {
  const [selectedGroupKey, setSelectedGroupKey] = React.useState<string>('all');
  const [saving, setSaving] = React.useState<boolean>(false);
  const [editingCatId, setEditingCatId] = React.useState<string | null>(null);
  const [editCatName, setEditCatName] = React.useState<string>('');
  const [editCatIcon, setEditCatIcon] = React.useState<string>('');
  const [editGroupKey, setEditGroupKey] = React.useState<string>('all');
  const [savingEdit, setSavingEdit] = React.useState<boolean>(false);

  useSyncOnChange([visible, activeType], () => {
    setSelectedGroupKey('all');
    setSaving(false);
    setEditingCatId(null);
    setEditCatName('');
    setEditCatIcon('');
    setEditGroupKey('all');
    setSavingEdit(false);
  });
  const expenseCategories = React.useMemo(
    () => filterSelectableCategories(categories, 'expense'),
    [categories]
  );
  const incomeCategories = React.useMemo(
    () => filterSelectableCategories(categories, 'income'),
    [categories]
  );
  const filteredCategories = activeType === 'expense' ? expenseCategories : incomeCategories;
  const activeTint = activeType === 'expense' ? Palette.primary : Palette.accentTeal;

  const canSubmit = !saving && !!newCatName.trim() && !!newCatIcon.trim();

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    try {
      await onCreateCategory();
    } finally {
      setSaving(false);
    }
  };

  const openInlineEditor = (cat: Category) => {
    AppHaptics.light();
    if (editingCatId === cat.id) {
      Keyboard.dismiss();
      setEditingCatId(null);
      return;
    }
    if (showAddForm) {
      onToggleAddForm(false);
    }
    setEditingCatId(cat.id);
    setEditCatName(cat.name);
    setEditCatIcon(cat.icon);
    setEditGroupKey(defaultGroupKeyForCategory(cat.name));
  };

  const submitInlineEdit = async (cat: Category) => {
    if (!onUpdateCategory || savingEdit) return;
    if (!editCatIcon.trim()) return;
    if (!cat.isDefault && !editCatName.trim()) return;
    Keyboard.dismiss();
    setSavingEdit(true);
    try {
      const ok = await onUpdateCategory({
        id: cat.id,
        icon: editCatIcon,
        name: cat.isDefault ? undefined : editCatName.trim(),
      });
      if (ok) {
        setEditingCatId(null);
      }
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
      presentation="push"
    >
      <ModalHeader
        title="Categories"
        subtitle="Manage expense and income tags"
        onClose={onClose}
        leadingIcon="back"
      />

            {/* Segmented Control */}
            <View style={styles.segmentedControl}>
              <TouchableOpacity
                style={[
                  styles.segmentBtn,
                  activeType === 'expense' && styles.segmentBtnActiveExpense,
                ]}
                onPress={() => {
                  AppHaptics.selection();
                  onChangeActiveType('expense');
                }}
              >
                <Text
                  style={[
                    styles.segmentBtnText,
                    activeType === 'expense' && styles.segmentBtnTextActive,
                  ]}
                >
                  Expense ({expenseCategories.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.segmentBtn,
                  activeType === 'income' && styles.segmentBtnActiveIncome,
                ]}
                onPress={() => {
                  AppHaptics.selection();
                  onChangeActiveType('income');
                }}
              >
                <Text
                  style={[
                    styles.segmentBtnText,
                    activeType === 'income' && styles.segmentBtnTextActive,
                  ]}
                >
                  Income ({incomeCategories.length})
                </Text>
              </TouchableOpacity>
            </View>

            <KeyboardSafeContainer>
              {!showAddForm ? (
                <TouchableOpacity
                  style={styles.openCreatorBtn}
                  onPress={() => {
                    AppHaptics.light();
                    setEditingCatId(null);
                    onToggleAddForm(true);
                  }}
                  activeOpacity={0.85}
                >
                  <View style={[styles.plusIconBox, { backgroundColor: activeTint }]}>
                    <Plus size={18} color={Palette.white} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.openCreatorTitle}>
                      Add New {activeType === 'expense' ? 'Expense' : 'Income'} Category
                    </Text>
                  </View>
                </TouchableOpacity>
              ) : (
                <View style={styles.creationBox}>
                  <Text style={styles.inputLabel}>
                    {activeType === 'expense' ? 'Expense' : 'Income'} Category Name <Text style={styles.requiredStar}>*</Text>
                  </Text>
                  <StableTextInput
                    style={styles.textInputBox}
                    placeholder="e.g. Subscriptions, Bonus"
                    placeholderTextColor={Palette.mutedSoft}
                    value={newCatName}
                    onChangeText={onChangeName}
                    maxLength={30}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />

                  <CategoryIconGridPicker
                    selectedGroupKey={selectedGroupKey}
                    onSelectGroupKey={setSelectedGroupKey}
                    selectedIcon={newCatIcon}
                    onSelectIcon={onChangeIcon}
                    activeTint={activeTint}
                    required={true}
                  />

                  <View style={styles.inlineActionRow}>
                    <TouchableOpacity
                      style={styles.cancelBtn}
                      onPress={() => {
                        Keyboard.dismiss();
                        onToggleAddForm(false);
                      }}
                    >
                      <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.saveBtn, { backgroundColor: activeTint }, !canSubmit && { opacity: 0.5 }]}
                      onPress={submit}
                      disabled={!canSubmit}
                      accessibilityRole="button"
                      accessibilityLabel="Save category"
                      accessibilityState={{ disabled: !canSubmit, busy: saving }}
                    >
                      {saving ? (
                        <>
                          <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 6 }} />
                          <Text style={styles.saveText}>Saving...</Text>
                        </>
                      ) : (
                        <>
                          <Check size={16} color={Palette.white} style={{ marginRight: 6 }} />
                          <Text style={styles.saveText}>Save Category</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              <View style={styles.listHeader}>
                <Text style={styles.listTitle}>
                  {activeType === 'expense' ? 'Expense' : 'Income'} Directory
                </Text>
              </View>

              {filteredCategories.map((cat) => {
                const tint = cat.type === 'expense' ? Palette.primary : Palette.accentTeal;
                const softBg = cat.type === 'expense' ? '#FDF0ED' : '#EBF7F4';
                const isEditing = editingCatId === cat.id;
                const canSaveEdit =
                  !savingEdit &&
                  !!editCatIcon.trim() &&
                  (cat.isDefault ? true : !!editCatName.trim());

                return (
                  <View
                    key={cat.id}
                    style={[
                      styles.listCard,
                      isEditing && { borderColor: tint },
                    ]}
                  >
                    <View style={styles.listCardRow}>
                      <TouchableOpacity
                        style={styles.listCardLeft}
                        onPress={() => onSelectCategory(cat)}
                        activeOpacity={0.75}
                      >
                        <View style={[styles.listIconBox, { backgroundColor: softBg }]}>
                          <CategoryIcon
                            name={isEditing ? editCatIcon : cat.icon}
                            size={20}
                            color={tint}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.listCardName}>
                            {isEditing && !cat.isDefault && editCatName.trim()
                              ? editCatName.trim()
                              : cat.name}
                          </Text>
                          <Text style={styles.listCardMeta}>
                            {cat.isDefault ? 'Standard' : 'Custom'}
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <View style={styles.listCardActions}>
                        {onUpdateCategory ? (
                          <TouchableOpacity
                            style={[
                              styles.editBtn,
                              isEditing && { backgroundColor: softBg },
                            ]}
                            onPress={() => openInlineEditor(cat)}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${cat.name}`}
                          >
                            <Pencil
                              size={16}
                              color={isEditing ? tint : Palette.muted}
                            />
                          </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity
                          style={styles.deleteBtn}
                          onPress={() => onDeleteCategory(cat.id, cat.name)}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${cat.name}`}
                        >
                          <Trash2 size={16} color={Palette.error} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {isEditing ? (
                      <View style={styles.inlineEditPanel}>
                        {!cat.isDefault ? (
                          <>
                            <Text style={styles.inputLabel}>
                              Category Name <Text style={styles.requiredStar}>*</Text>
                            </Text>
                            <StableTextInput
                              style={styles.textInputBox}
                              placeholder="Category name"
                              placeholderTextColor={Palette.mutedSoft}
                              value={editCatName}
                              onChangeText={setEditCatName}
                              maxLength={30}
                              returnKeyType="done"
                              onSubmitEditing={Keyboard.dismiss}
                            />
                          </>
                        ) : null}

                        <CategoryIconGridPicker
                          selectedGroupKey={editGroupKey}
                          onSelectGroupKey={setEditGroupKey}
                          selectedIcon={editCatIcon}
                          onSelectIcon={setEditCatIcon}
                          activeTint={tint}
                          compact={true}
                        />

                        <View style={styles.inlineActionRow}>
                          <TouchableOpacity
                            style={styles.cancelBtn}
                            onPress={() => {
                              Keyboard.dismiss();
                              setEditingCatId(null);
                            }}
                          >
                            <Text style={styles.cancelText}>Cancel</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              styles.saveBtn,
                              { backgroundColor: tint },
                              !canSaveEdit && { opacity: 0.5 },
                            ]}
                            onPress={() => submitInlineEdit(cat)}
                            disabled={!canSaveEdit}
                            accessibilityRole="button"
                            accessibilityLabel={`Save ${cat.name}`}
                            accessibilityState={{ disabled: !canSaveEdit, busy: savingEdit }}
                          >
                            {savingEdit ? (
                              <>
                                <ActivityIndicator
                                  size="small"
                                  color={Palette.white}
                                  style={{ marginRight: 6 }}
                                />
                                <Text style={styles.saveText}>Saving...</Text>
                              </>
                            ) : (
                              <>
                                <Check
                                  size={16}
                                  color={Palette.white}
                                  style={{ marginRight: 6 }}
                                />
                                <Text style={styles.saveText}>Save Changes</Text>
                              </>
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </KeyboardSafeContainer>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 14,
    padding: 4,
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 10,
  },
  segmentBtnActiveExpense: {
    backgroundColor: Palette.primary,
  },
  segmentBtnActiveIncome: {
    backgroundColor: Palette.accentTeal,
  },
  segmentBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  segmentBtnTextActive: {
    color: Palette.white,
  },
  openCreatorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    padding: 12,
    borderRadius: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  plusIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  openCreatorTitle: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  creationBox: {
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Palette.hairline,
  },
  inputLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 5,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  textInputBox: {
    ...Typography.body,
    fontSize: 14,
    backgroundColor: Palette.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    color: Palette.ink,
  },
  groupChipsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 4,
    marginBottom: 8,
  },
  groupChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  groupChipActive: {
    borderColor: Palette.primary,
  },
  groupChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.ink,
  },
  groupChipTextActive: {
    color: Palette.white,
    fontWeight: '600',
  },
  iconScrollBox: {
    height: 240,
    maxHeight: 280,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 10,
    marginBottom: 10,
  },
  iconScrollView: {
    flex: 1,
  },
  iconGridContent: {
    paddingBottom: 4,
  },
  iconRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  iconCell: {
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: Palette.white,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  cancelText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
  },
  saveBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  saveText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.white,
  },
  listHeader: {
    marginBottom: 8,
    marginTop: 4,
  },
  listTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  listCard: {
    backgroundColor: Palette.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  listCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listCardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editBtn: {
    padding: 6,
    borderRadius: 8,
  },
  inlineEditPanel: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Palette.hairline,
  },
  listCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  listIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  listCardName: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  listCardMeta: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 1,
  },
  deleteBtn: {
    padding: 6,
  },
});
