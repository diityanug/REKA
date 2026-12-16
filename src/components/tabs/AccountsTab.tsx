import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Plus, CreditCard, Layers, ArrowUpDown, FileText, List } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { Wallet, CurrencyType, AllocationPlan } from '../../types';
import { AppHaptics } from '../../utils/haptics';
import { getSetting, setSetting } from '../../services/database';
import { AccountCardItem } from '../AccountCardItem';
import { AllocationPlanCard } from '../AllocationPlanCard';
import { AppleWalletStack } from '../AppleWalletStack';

interface AccountsTabProps {
  wallets: Wallet[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  allocationPlans: AllocationPlan[];
  onOpenAccountDetail: (w: Wallet) => void;
  onOpenAddAccount: () => void;
  onImportStatement?: () => void;
  onOpenManageOrder?: () => void;
  onCreateAllocationPlan: () => void;
  onSelectAllocationPlan: (plan: AllocationPlan) => void;
  onEditAllocationPlan: (plan: AllocationPlan) => void;
}

export const AccountsTab = React.memo<AccountsTabProps>(({
  wallets,
  activeCurrency,
  privacyMode,
  allocationPlans = [],
  onOpenAccountDetail,
  onOpenAddAccount,
  onImportStatement,
  onOpenManageOrder,
  onCreateAllocationPlan,
  onSelectAllocationPlan,
  onEditAllocationPlan,
}) => {
  const [viewMode, setViewMode] = useState<'stack' | 'list'>('stack');

  useEffect(() => {
    let cancelled = false;
    getSetting('accounts_view_mode', 'stack')
      .then((val) => {
        if (!cancelled && (val === 'stack' || val === 'list')) {
          setViewMode(val);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggleViewMode = () => {
    AppHaptics.selection();
    setViewMode((prev) => {
      const next = prev === 'stack' ? 'list' : 'stack';
      setSetting('accounts_view_mode', next).catch(() => {});
      return next;
    });
  };

  return (
    <View>
      <View style={styles.bannerHeader}>
        <Text style={styles.bannerTitle}>Accounts</Text>
      </View>

      {/* Allocation Plans Section */}
      <View style={styles.sectionHeaderRow}>
        <View style={styles.titleWithIcon}>
          <Layers size={16} color={Palette.primary} style={{ marginRight: 8 }} />
          <Text style={styles.sectionHeaderTitle}>Allocation Plans</Text>
        </View>
        {allocationPlans.length > 0 ? (
          <TouchableOpacity
            onPress={() => {
              AppHaptics.light();
              onCreateAllocationPlan();
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Create new allocation plan"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.newPlanLink}>+ New</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {allocationPlans.length === 0 ? (
        <TouchableOpacity
          style={styles.emptyPlanBox}
          onPress={() => {
            AppHaptics.light();
            onCreateAllocationPlan();
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Create allocation plan"
        >
          <View style={styles.emptyPlanIconCircle}>
            <Layers size={22} color={Palette.primary} />
          </View>
          <Text style={styles.emptyPlanTitle}>No Allocation Plans Yet</Text>
          <Text style={styles.emptyPlanDesc}>
            Create an allocation card to organize budget breakdown across needs and savings.
          </Text>
          <View style={styles.createPlanBadge}>
            <Plus size={14} color={Palette.white} style={{ marginRight: 6 }} />
            <Text style={styles.createPlanBadgeText}>Create Allocation Plan</Text>
          </View>
        </TouchableOpacity>
      ) : (
        <View style={styles.planListWrap}>
          {allocationPlans.map((plan) => (
            <AllocationPlanCard
              key={plan.id}
              plan={plan}
              activeCurrency={activeCurrency}
              privacyMode={privacyMode}
              onPress={onSelectAllocationPlan}
              onEdit={onEditAllocationPlan}
            />
          ))}
        </View>
      )}

      {/* Accounts Section Header (Macro-whitespace separates Plans vs Accounts) */}
      <View style={[styles.sectionHeaderRow, styles.accountsSectionHeader]}>
        <View style={styles.titleWithIcon}>
          <CreditCard size={16} color={Palette.primary} style={{ marginRight: 8 }} />
          <Text style={styles.sectionHeaderTitle} numberOfLines={1}>Your Accounts</Text>
        </View>
        {wallets.length > 0 ? (
          <View style={styles.accountsHeaderActions}>
            <TouchableOpacity
              style={styles.viewModeChip}
              onPress={handleToggleViewMode}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${viewMode === 'stack' ? 'list' : 'wallet stack'} view`}
            >
              {viewMode === 'stack' ? (
                <List size={14} color={Palette.ink} style={{ marginRight: 4 }} />
              ) : (
                <Layers size={14} color={Palette.ink} style={{ marginRight: 4 }} />
              )}
              <Text style={styles.viewModeChipText}>
                {viewMode === 'stack' ? 'List' : 'Stack'}
              </Text>
            </TouchableOpacity>
            {wallets.length > 1 && onOpenManageOrder ? (
              <TouchableOpacity
                style={styles.reorderHeaderBtn}
                onPress={() => {
                  AppHaptics.light();
                  onOpenManageOrder();
                }}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 3, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Reorder accounts"
              >
                <ArrowUpDown size={14} color={Palette.muted} style={{ marginRight: 5 }} />
                <Text style={styles.reorderHeaderText}>Reorder</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Add New Account & Import Statement Row (hidden when the empty state owns the CTA) */}
      {wallets.length > 0 ? (
        <View style={styles.actionButtonGroup}>
          <TouchableOpacity
            style={styles.addAccountBtn}
            onPress={onOpenAddAccount}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Add new account"
          >
            <Plus size={16} color={Palette.white} style={{ marginRight: 6 }} />
            <Text
              style={styles.addAccountBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              Add Account
            </Text>
          </TouchableOpacity>

          {onImportStatement ? (
            <TouchableOpacity
              style={styles.statementActionBtn}
              onPress={() => {
                AppHaptics.light();
                onImportStatement();
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Import e-Statement"
            >
              <FileText size={15} color={Palette.ink} style={{ marginRight: 6 }} />
              <Text
                style={styles.statementActionBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
              >
                e-Statement
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* Wallets List — single empty state with one CTA */}
      {wallets.length === 0 ? (
        <View style={styles.emptyCard}>
          <CreditCard size={36} color={Palette.mutedSoft} />
          <Text style={styles.emptyTitle}>No accounts yet</Text>
          <Text style={styles.emptyDesc}>
            Create your first bank, cash, or e-wallet account to start tracking.
          </Text>
          <TouchableOpacity
            style={styles.emptyCtaBtn}
            onPress={() => {
              AppHaptics.light();
              onOpenAddAccount();
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Add account"
          >
            <Plus size={15} color={Palette.white} style={{ marginRight: 6 }} />
            <Text style={styles.emptyCtaBtnText}>Add Account</Text>
          </TouchableOpacity>
        </View>
      ) : viewMode === 'stack' ? (
        <AppleWalletStack
          wallets={wallets}
          privacyMode={privacyMode}
          onOpenAccountDetail={onOpenAccountDetail}
        />
      ) : (
        wallets.map((w) => (
          <AccountCardItem
            key={w.id}
            wallet={w}
            privacyMode={privacyMode}
            onPress={onOpenAccountDetail}
            variant="full"
          />
        ))
      )}
    </View>
  );
});

AccountsTab.displayName = 'AccountsTab';

const styles = StyleSheet.create({
  bannerHeader: {
    marginBottom: 20,
  },
  bannerTitle: {
    ...Typography.editorialTitle,
    fontSize: 22,
    color: Palette.ink,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  accountsSectionHeader: {
    marginTop: 12,
    marginBottom: 14,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  sectionHeaderTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
    flexShrink: 1,
  },
  newPlanLink: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  planListWrap: {
    marginBottom: 4,
  },
  accountsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  viewModeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  viewModeChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  reorderHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  reorderHeaderText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  emptyPlanBox: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderStyle: 'dashed',
    marginBottom: 16,
  },
  emptyPlanIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF0ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyPlanTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
    marginBottom: 6,
  },
  emptyPlanDesc: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
    paddingHorizontal: 8,
  },
  createPlanBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  createPlanBadgeText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.white,
  },
  actionButtonGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  addAccountBtn: {
    flex: 1,
    minWidth: 0,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  statementActionBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 16,
    borderRadius: 14,
    flexShrink: 0,
  },
  statementActionBtnText: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  addAccountBtnText: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.white,
    flexShrink: 1,
  },
  emptyCard: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 18,
    padding: 28,
    alignItems: 'center',
    marginTop: 4,
  },
  emptyTitle: {
    ...Typography.subheading,
    fontSize: 16,
    color: Palette.ink,
    marginTop: 10,
  },
  emptyDesc: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    textAlign: 'center',
    marginTop: 4,
  },
  emptyCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 14,
  },
  emptyCtaBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.white,
  },
});
