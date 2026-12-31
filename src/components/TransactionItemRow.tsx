import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { Transaction } from '../types';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { classifyDepositTransaction } from '../utils/deposits';
import { CategoryIcon } from './CategoryIcon';
import { ScalePressable } from './MotionPrimitives';

interface TransactionItemRowProps {
  transaction: Transaction;
  categoryIcon: string;
  walletName?: string;
  privacyMode: boolean;
  selectionMode?: boolean;
  isSelected?: boolean;
  isLastInSection?: boolean;
  /** Contextual transfer flow in ledger mode: 'neutral' (All Accounts / same-wallet), 'out' (sender), 'in' (recipient). */
  transferFlow?: 'neutral' | 'out' | 'in';
  displayMerchantName?: string;
  displayAmount?: number;
  displayCurrency?: Transaction['currency'];
  onPress: (tx: Transaction) => void;
  onLongPress?: (tx: Transaction) => void;
}

export const TransactionItemRow = React.memo<TransactionItemRowProps>(({
  transaction: tx,
  categoryIcon,
  walletName,
  privacyMode,
  selectionMode = false,
  isSelected = false,
  isLastInSection = false,
  transferFlow,
  displayMerchantName,
  displayAmount,
  displayCurrency,
  onPress,
  onLongPress,
}) => {
  const isTransfer =
    Boolean(tx.transferPairId) ||
    (tx.category || '').trim().toLowerCase() === 'transfer' ||
    (tx.paymentMethod || '').trim().toLowerCase() === 'transfer';
  const isExpense = tx.type === 'expense';

  // Dedicated extra metadata for transactions with loan/repayment context
  const isLent = Boolean(tx.isLent);
  const isRepayment = Boolean(tx.lentParentTxId);
  const hasExtraInfo = isLent || isRepayment;

  let extraTitle = '';
  let extraBadgeLabel = '';
  let extraBadgeTextStyle = styles.subBarBadgeWarningText;

  if (isLent) {
    const isSettled = tx.lentStatus === 'settled';
    const isPartial = tx.lentStatus === 'partial';
    const isBorrowed = tx.type === 'income';
    const counterparty = privacyMode ? '' : tx.lentTo?.trim();
    extraTitle = isBorrowed
      ? counterparty
        ? `Borrowed from ${counterparty}`
        : 'Borrowed Money'
      : counterparty
        ? `Lent to ${counterparty}`
        : 'Lent Money';
    if (isSettled) {
      extraBadgeLabel = 'Settled';
      extraBadgeTextStyle = styles.subBarBadgeSuccessText;
    } else if (isPartial) {
      extraBadgeLabel = 'Partial';
      extraBadgeTextStyle = styles.subBarBadgeWarningText;
    } else {
      extraBadgeLabel = 'Unsettled';
      extraBadgeTextStyle = styles.subBarBadgeWarningText;
    }
  } else if (isRepayment) {
    const isDebtRepayment = tx.type === 'expense';
    extraTitle = isDebtRepayment ? 'Debt Repayment' : 'Loan Repayment';
    extraBadgeLabel = 'Repayment';
    extraBadgeTextStyle = styles.subBarBadgeTealText;
  }

  const isArchived = Boolean(
    tx.deletedWalletName ||
      tx.deletedPocketName ||
      tx.pairedDeletedWalletName ||
      tx.pairedDeletedPocketName
  );

  const resolvedAccountLabel = walletName?.trim()
    ? walletName.trim()
    : tx.deletedWalletName
      ? `${tx.deletedWalletName} (Deleted)`
      : tx.pairedDeletedWalletName
        ? `${tx.pairedDeletedWalletName} (Deleted)`
        : '';

  const shownAmount = displayAmount !== undefined ? displayAmount : tx.amount;
  const shownCurrency = displayCurrency ?? tx.currency;
  const shownMerchant = displayMerchantName ?? tx.merchantName;
  const effectiveFlow: 'neutral' | 'out' | 'in' =
    isTransfer && !tx.investmentAssetId
      ? transferFlow ?? 'neutral'
      : isExpense
        ? 'out'
        : 'in';
  const ledgerAmount = privacyMode
    ? '••••••'
    : `${effectiveFlow === 'out' ? '- ' : ''}${formatCurrency(
        Math.abs(shownAmount),
        shownCurrency,
        false
      )}`;
  const ledgerAmountColor = privacyMode
    ? Palette.ink
    : isTransfer
      ? Palette.ink
      : isExpense
        ? Palette.error
        : Palette.success;
  const depositTx = classifyDepositTransaction(tx);
  const ledgerCategoryLabel = depositTx
    ? depositTx.kind === 'interest'
      ? 'Interest'
      : 'Deposit'
    : tx.investmentAssetId
      ? 'Investment'
      : isTransfer
        ? 'Transfer'
        : tx.category?.trim() || (isExpense ? 'Expense' : 'Income');
  const ledgerAccountText = resolvedAccountLabel || 'Main Balance';
  const ledgerDateStr = formatDateTime(tx.timestamp);

  const showCheckbox = selectionMode && (!isArchived || !isTransfer);

  return (
    <View style={styles.ledgerItemShell}>
      <ScalePressable
        contentStyle={[
          styles.ledgerRowOuter,
          isSelected && styles.ledgerRowSelected,
        ]}
        scaleTo={0.988}
        activeOpacity={0.9}
        onPress={() => onPress(tx)}
        onLongPress={() => onLongPress?.(tx)}
        accessibilityRole="button"
        accessibilityLabel={`${shownMerchant}, ${ledgerAccountText}, ${ledgerCategoryLabel}, ${
          privacyMode ? 'amount hidden' : ledgerAmount
        }. Open details.`}
      >
        <View style={styles.txRow}>
          {showCheckbox ? (
            <View
              style={[
                styles.checkboxCircle,
                isSelected && styles.checkboxCircleSelected,
              ]}
            >
              {isSelected && <Check size={12} color={Palette.white} strokeWidth={3} />}
            </View>
          ) : null}

          <View
            style={[
              styles.ledgerIconCircle,
              {
                backgroundColor: isTransfer
                  ? Palette.surfaceSoft
                  : isExpense
                    ? Palette.tintExpense
                    : Palette.tintIncome,
              },
            ]}
          >
            <CategoryIcon
              name={isTransfer ? 'Transfer' : categoryIcon}
              size={18}
              color={
                isTransfer
                  ? Palette.muted
                  : isExpense
                    ? Palette.error
                    : Palette.success
              }
            />
          </View>

          <View style={styles.ledgerInfoCol}>
            <Text style={styles.ledgerTitle}>
              {shownMerchant}
            </Text>
            <Text style={styles.ledgerMeta}>
              {ledgerAccountText}
            </Text>
            {ledgerDateStr ? (
              <Text style={styles.ledgerDate}>
                {ledgerDateStr}
              </Text>
            ) : null}
            {hasExtraInfo ? (
              <Text
                style={[
                  styles.ledgerExtraText,
                  isRepayment && isExpense
                    ? styles.ledgerExtraDebtText
                    : extraBadgeTextStyle,
                ]}
              >
                {extraTitle} · {extraBadgeLabel}
              </Text>
            ) : null}
          </View>

          <View style={styles.ledgerAmountCol}>
            <Text
              style={[styles.ledgerAmountText, { color: ledgerAmountColor }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {ledgerAmount}
            </Text>
            <Text style={styles.ledgerTypeCaption}>
              {ledgerCategoryLabel}
            </Text>
          </View>
        </View>
      </ScalePressable>
      {!isLastInSection ? (
        <View
          style={[
            styles.ledgerInsetDivider,
            showCheckbox && styles.ledgerInsetDividerWithCheck,
          ]}
        />
      ) : null}
    </View>
  );
});

TransactionItemRow.displayName = 'TransactionItemRow';

const styles = StyleSheet.create({
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkboxCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    backgroundColor: Palette.white,
  },
  checkboxCircleSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  subBarBadgeWarningText: {
    color: Palette.accentAmber,
  },
  subBarBadgeSuccessText: {
    color: Palette.success,
  },
  subBarBadgeTealText: {
    color: Palette.accentTeal,
  },
  ledgerItemShell: {
    backgroundColor: Palette.white,
  },
  ledgerRowOuter: {
    backgroundColor: Palette.white,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  ledgerInsetDivider: {
    height: 1,
    backgroundColor: Palette.hairline,
    marginLeft: 76, // 20 (pad) + 42 (icon) + 14 (gap) — aligns with text column
    marginRight: 20,
  },
  ledgerInsetDividerWithCheck: {
    marginLeft: 110, // + 22 (checkbox) + 12 (margin)
  },
  ledgerRowSelected: {
    backgroundColor: Palette.tintExpense,
  },
  ledgerIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  ledgerInfoCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 14,
  },
  ledgerTitle: {
    ...Typography.body,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '700',
    color: Palette.ink,
  },
  ledgerMeta: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 4,
  },
  ledgerDate: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    color: Palette.mutedSoft,
    marginTop: 3,
  },
  ledgerExtraText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  ledgerExtraDebtText: {
    color: Palette.primary,
  },
  ledgerAmountCol: {
    maxWidth: '42%',
    alignItems: 'flex-end',
    justifyContent: 'center',
    alignSelf: 'center',
    flexShrink: 0,
  },
  ledgerAmountText: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  ledgerTypeCaption: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.mutedSoft,
    marginTop: 3,
    textAlign: 'right',
  },
});
