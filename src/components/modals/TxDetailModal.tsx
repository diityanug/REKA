import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Image,
} from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { OverlayPortal, useOverlayLayer } from '../OverlayHost';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Trash2,
  Pencil,
  Copy,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  ArrowLeftRight,
  Building2,
  Smartphone,
  Banknote,
  ShieldCheck,
  TrendingUp,
  CreditCard,
  HandCoins,
  CheckCircle2,
  ChevronRight,
  Lock,
  Image as ImageIcon,
  Maximize2,
  FileText,
  X,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { Palette, Typography } from '../../theme/tokens';
import {
  Transaction,
  TransactionItem,
  Wallet,
  Pocket,
  isReservedTransferCategory,
} from '../../types';
import { getTransactionItems, getLentRepayments } from '../../services/database';
import { classifyDepositTransaction } from '../../utils/deposits';
import { sanitizeLocalReceiptUri } from '../../utils/receiptStorage';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  formatCurrency,
  formatDateTime,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { CategoryIcon } from '../CategoryIcon';
import { PaymentMethodIcon } from '../PaymentMethodIcon';
import { BottomSheetModal } from '../BottomSheetModal';

interface TxDetailModalProps {
  transaction: Transaction | null;
  categoryIcon: string;
  pocketName?: string;
  wallets?: Wallet[];
  pockets?: Pocket[];
  transactions?: Transaction[];
  privacyMode: boolean;
  onEdit: (tx: Transaction) => void;
  onDuplicate: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  onRecordRepayment?: (tx: Transaction) => void;
  onRemoveReceiptPhoto?: (txId: string) => void | Promise<void>;
  onClose: () => void;
}

interface DetailRowItem {
  key: string;
  label: string;
  content: React.ReactNode;
}

const AccountIcon: React.FC<{ type?: string; size: number; color: string }> = ({
  type,
  size,
  color,
}) => {
  const t = (type || '').toLowerCase();
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'credit card' || t === 'creditcard') return <CreditCard size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
};

export const TxDetailModal: React.FC<TxDetailModalProps> = ({
  transaction: tx,
  categoryIcon,
  pocketName,
  wallets = [],
  pockets = [],
  transactions = [],
  privacyMode,
  onEdit,
  onDuplicate,
  onDelete,
  onRecordRepayment,
  onRemoveReceiptPhoto,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [photoViewerVisible, setPhotoViewerVisible] = useState<boolean>(false);
  const closePhotoViewer = useCallback(() => {
    setPhotoViewerVisible(false);
    return true;
  }, []);
  const { overlayId: photoViewerOverlayId } = useOverlayLayer(
    photoViewerVisible,
    photoViewerVisible,
    closePhotoViewer
  );

  // Always close fullscreen receipt preview when TxDetailModal closes or switches transaction
  const txId = tx?.id;
  useSyncOnChange([txId], () => {
    setPhotoViewerVisible(false);
  });

  const latestTx = tx ? (transactions.find((t) => t.id === tx.id) || tx) : null;
  const currentTx = useLastDefined(latestTx);
  const safeReceiptUri = sanitizeLocalReceiptUri(currentTx?.imageUri);
  // Never inherit the previously viewed transaction's icon: fall back per render.
  const currentCategoryIcon =
    categoryIcon && categoryIcon !== 'HelpCircle' ? categoryIcon : 'CircleEllipsis';
  const livePocketName = latestTx ? (latestTx.pocketId ? pocketName || '' : '') : undefined;
  const currentPocketName = useLastDefined(livePocketName) || undefined;

  // Receipt line items are loaded on demand (kept out of the global transaction list to save memory)
  const [loadedItems, setLoadedItems] = useState<{ txId: string; items: TransactionItem[] } | null>(
    null
  );
  const [loadedRepayments, setLoadedRepayments] = useState<{ txId: string; items: Transaction[] } | null>(
    null
  );
  const activeTxId = latestTx?.id;

  useEffect(() => {
    if (!activeTxId) return;
    let cancelled = false;
    getTransactionItems(activeTxId)
      .then((items) => {
        if (!cancelled) setLoadedItems({ txId: activeTxId, items });
      })
      .catch(() => {
        if (!cancelled) setLoadedItems({ txId: activeTxId, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [activeTxId]);

  useEffect(() => {
    if (!activeTxId || !latestTx?.isLent) return;
    let cancelled = false;
    getLentRepayments(activeTxId)
      .then((list) => {
        if (!cancelled) setLoadedRepayments({ txId: activeTxId, items: list });
      })
      .catch(() => {
        if (!cancelled) setLoadedRepayments({ txId: activeTxId, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTxId,
    latestTx?.isLent,
    latestTx?.lentRepaidAmount,
    latestTx?.lentStatus,
    latestTx?.amount,
    latestTx?.timestamp,
    transactions,
  ]);

  if (!currentTx) return null;

  const txItems = loadedItems && loadedItems.txId === currentTx.id ? loadedItems.items : [];
  const repayments =
    loadedRepayments && loadedRepayments.txId === currentTx.id && currentTx.isLent
      ? loadedRepayments.items
      : [];

  const isExpense = currentTx.type === 'expense';
  const depositTx = classifyDepositTransaction(currentTx);
  const isInvestmentTrade = Boolean(currentTx.investmentAssetId);
  const isInvestmentSell =
    isInvestmentTrade && (currentTx.investmentAction === 'sell' || !isExpense);
  const isTransfer =
    !isInvestmentTrade &&
    (isReservedTransferCategory(currentTx.category) ||
      (currentTx.paymentMethod || '').trim().toLowerCase() === 'transfer' ||
      Boolean(currentTx.transferPairId));

  const currentWallet = wallets.find((w) => w.id === currentTx.walletId);
  const currentWalletName = currentTx.deletedWalletName
    ? `${currentTx.deletedWalletName} (Deleted)`
    : currentWallet?.name || 'Account';
  const resolvedPocketName = currentTx.deletedPocketName
    ? `${currentTx.deletedPocketName} (Deleted)`
    : currentPocketName;

  let fromAccountName = '';
  let toAccountName = '';
  let fromWallet: Wallet | undefined;
  let toWallet: Wallet | undefined;
  let fromPocketLabel = '';
  let toPocketLabel = '';

  if (isTransfer) {
    const toMatch = currentTx.merchantName.match(/^(.+?)\s+to\s+(.+)$/i);
    let parsedFromName = '';
    let parsedToName = '';
    if (toMatch && !currentTx.merchantName.toLowerCase().startsWith('transfer to')) {
      parsedFromName = toMatch[1].trim();
      parsedToName = toMatch[2].trim();
    } else if (currentTx.type === 'income') {
      parsedFromName = currentTx.merchantName.replace(/^Transfer from\s+/i, '').trim();
    } else {
      parsedToName = currentTx.merchantName.replace(/^Transfer to\s+/i, '').trim();
    }

    const byName = (name: string, excludeId?: string) =>
      name
        ? wallets.find(
            (w) => w.name.toLowerCase() === name.toLowerCase() && w.id !== excludeId
          )
        : undefined;

    const isIncoming = currentTx.type === 'income';
    const pairedTx = currentTx.transferPairId
      ? transactions.find((t) => t.id === currentTx.transferPairId)
      : undefined;
    const pairedWallet = pairedTx
      ? wallets.find((w) => w.id === pairedTx.walletId)
      : undefined;

    fromWallet = isIncoming ? pairedWallet : currentWallet;
    toWallet = isIncoming ? currentWallet : pairedWallet;

    const fromDeletedName = isIncoming
      ? pairedTx?.deletedWalletName || currentTx.pairedDeletedWalletName
      : currentTx.deletedWalletName;
    const toDeletedName = isIncoming
      ? currentTx.deletedWalletName
      : pairedTx?.deletedWalletName || currentTx.pairedDeletedWalletName;

    // Only resolve missing wallet metadata by name when that side is NOT archived/deleted,
    // so a newly recreated wallet with the same name never leaks its type/account number onto an archived leg.
    if (!fromWallet && !fromDeletedName) fromWallet = byName(parsedFromName, currentWallet?.id);
    if (!toWallet && !toDeletedName) toWallet = byName(parsedToName, currentWallet?.id);

    fromAccountName = fromDeletedName
      ? `${fromDeletedName} (Deleted)`
      : fromWallet?.name || parsedFromName;
    toAccountName = toDeletedName
      ? `${toDeletedName} (Deleted)`
      : toWallet?.name || parsedToName;

    const fromPocketId = isIncoming
      ? pairedTx?.pocketId || currentTx.pairedPocketId
      : currentTx.pocketId;
    const toPocketId = isIncoming
      ? currentTx.pocketId
      : pairedTx?.pocketId || currentTx.pairedPocketId;
    const fromDeletedPocketName = isIncoming
      ? pairedTx?.deletedPocketName || currentTx.pairedDeletedPocketName
      : currentTx.deletedPocketName;
    const toDeletedPocketName = isIncoming
      ? currentTx.deletedPocketName
      : pairedTx?.deletedPocketName || currentTx.pairedDeletedPocketName;

    const fromPocket = fromPocketId ? pockets.find((p) => p.id === fromPocketId) : undefined;
    const toPocket = toPocketId ? pockets.find((p) => p.id === toPocketId) : undefined;

    fromPocketLabel = fromDeletedPocketName
      ? `${fromDeletedPocketName} (Deleted)`
      : fromPocket?.name || '';
    toPocketLabel = toDeletedPocketName
      ? `${toDeletedPocketName} (Deleted)`
      : toPocket?.name || '';
  }

  const pairedTransferTx =
    isTransfer && currentTx.transferPairId
      ? transactions.find((t) => t.id === currentTx.transferPairId)
      : undefined;

  const parentLentTx = currentTx.lentParentTxId
    ? transactions.find((t) => t.id === currentTx.lentParentTxId)
    : undefined;

  const hasArchivedRepaymentWallet = repayments.some((rp) => Boolean(rp.deletedWalletName));
  const hasArchivedRepaymentPocket = repayments.some((rp) => Boolean(rp.deletedPocketName));

  const isArchived = Boolean(
    currentTx.deletedWalletName ||
      currentTx.deletedPocketName ||
      currentTx.pairedDeletedWalletName ||
      currentTx.pairedDeletedPocketName ||
      pairedTransferTx?.deletedWalletName ||
      pairedTransferTx?.deletedPocketName ||
      parentLentTx?.deletedWalletName ||
      parentLentTx?.deletedPocketName ||
      hasArchivedRepaymentWallet ||
      hasArchivedRepaymentPocket
  );

  const isCrossCurrency = !!(
    (fromWallet && toWallet && fromWallet.currency !== toWallet.currency) ||
    (pairedTransferTx && pairedTransferTx.currency !== currentTx.currency)
  );

  // Extract clean user notes (strip any legacy auto-generated conversion/rate/qty strings)
  const rawNotes = currentTx.notes || '';
  const investmentNoteParts = isInvestmentTrade
    ? rawNotes
        .split(/\s*•\s*/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    : [];
  const investmentRateNotePart = isInvestmentTrade
    ? investmentNoteParts.find((part) => /^Rate:\s*/i.test(part)) || ''
    : '';
  const investmentQtyNotePart = isInvestmentTrade
    ? investmentNoteParts.find(
        (part) => /^Qty:\s*/i.test(part) || /^\d[\d.,]*\s+[A-Z]{3}$/.test(part)
      ) || ''
    : '';

  const cleanDisplayNotes = (
    isTransfer
      ? rawNotes
          .split(/\s*•\s*/)
          .map((part) => part.trim())
          .filter(
            (part) =>
              part.length > 0 &&
              !/^Converted\s+(to|from)\s+(USD|IDR)$/i.test(part) &&
              !/^Rate:\s*1\s*USD\s*=/i.test(part) &&
              !/^Transfer\s+(to|from)\s+/i.test(part)
          )
          .join(' • ')
      : isInvestmentTrade
        ? investmentNoteParts
            .filter(
              (part) =>
                !/^Converted\s+(to|from)\s+(USD|IDR)$/i.test(part) &&
                !/^Rate:\s*/i.test(part) &&
                !/^Qty:\s*/i.test(part) &&
                !/^\d[\d.,]*\s+[A-Z]{3}$/.test(part)
            )
            .join(' • ')
        : rawNotes
  ).trim();

  // Resolve cross-currency conversion rate & amounts
  const resolvedExchangeRate = (() => {
    if (currentTx.exchangeRate && currentTx.exchangeRate > 0) return currentTx.exchangeRate;
    if (pairedTransferTx?.exchangeRate && pairedTransferTx.exchangeRate > 0) {
      return pairedTransferTx.exchangeRate;
    }
    const rateMatch = rawNotes.match(/Rate:\s*1\s*USD\s*=\s*Rp\s*([\d.,]+)/i);
    if (rateMatch && rateMatch[1]) {
      const parsed = Number(rateMatch[1].replace(/\./g, '').replace(',', '.'));
      if (isFinite(parsed) && parsed > 0) return parsed;
    }
    if (pairedTransferTx && pairedTransferTx.currency !== currentTx.currency) {
      const idrAmt =
        currentTx.currency === 'IDR' ? Math.abs(currentTx.amount) : Math.abs(pairedTransferTx.amount);
      const usdAmt =
        currentTx.currency === 'USD' ? Math.abs(currentTx.amount) : Math.abs(pairedTransferTx.amount);
      if (usdAmt > 0) return Math.round(idrAmt / usdAmt);
    }
    return 0;
  })();

  const fromCurrency =
    fromWallet?.currency || (isExpense ? currentTx.currency : pairedTransferTx?.currency || 'IDR');
  const toCurrency =
    toWallet?.currency || (!isExpense ? currentTx.currency : pairedTransferTx?.currency || 'USD');
  const fromTransferAmount = isExpense
    ? Math.abs(currentTx.amount)
    : pairedTransferTx
      ? Math.abs(pairedTransferTx.amount)
      : resolvedExchangeRate > 0
        ? fromCurrency === 'IDR'
          ? Math.round(Math.abs(currentTx.amount) * resolvedExchangeRate)
          : Math.round((Math.abs(currentTx.amount) / resolvedExchangeRate) * 100) / 100
        : null;
  const toTransferAmount = !isExpense
    ? Math.abs(currentTx.amount)
    : pairedTransferTx
      ? Math.abs(pairedTransferTx.amount)
      : resolvedExchangeRate > 0
        ? toCurrency === 'IDR'
          ? Math.round(Math.abs(currentTx.amount) * resolvedExchangeRate)
          : Math.round((Math.abs(currentTx.amount) / resolvedExchangeRate) * 100) / 100
        : null;

  // Lent / Borrowed progress calculations
  const lentRepaidAmt = roundCurrencyAmount(currentTx.lentRepaidAmount || 0, currentTx.currency);
  const lentRemainingAmt = Math.max(
    0,
    roundCurrencyAmount(Math.abs(currentTx.amount) - lentRepaidAmt, currentTx.currency)
  );
  const lentProgressPct =
    Math.abs(currentTx.amount) > 0
      ? Math.min(100, Math.round((lentRepaidAmt / Math.abs(currentTx.amount)) * 100))
      : 0;
  const isLentSettled = currentTx.lentStatus === 'settled' || lentRemainingAmt <= 0;

  // Ambient pastel theme + distinct semantic hero circle colors aligned with REKA's palette
  const heroTheme = (() => {
    if (isInvestmentTrade) {
      if (isInvestmentSell) {
        return {
          id: 'investment_sell',
          circleBg: '#2FA36B',
          miniIconColor: '#1E8754',
          amountColor: '#1E8754',
          washTop: '#E3F8EE',
          washMid: '#F1FBF6',
          pillBg: '#D9F2E6',
          pillText: '#1D6B50',
          pillIcon: '#268C69',
        };
      }
      return {
        id: 'investment_buy',
        circleBg: '#3B82F6',
        miniIconColor: '#2563EB',
        amountColor: Palette.ink,
        washTop: '#E9F2FF',
        washMid: '#F4F8FF',
        pillBg: '#DCEAFF',
        pillText: '#1E4C9A',
        pillIcon: '#2563EB',
      };
    }
    if (isTransfer) {
      return {
        id: 'transfer',
        circleBg: '#3B82F6',
        miniIconColor: '#2563EB',
        amountColor: Palette.ink,
        washTop: '#E9F2FF',
        washMid: '#F4F8FF',
        pillBg: '#DCEAFF',
        pillText: '#1E4C9A',
        pillIcon: '#2563EB',
      };
    }
    if (currentTx.isLent) {
      return {
        id: 'lent',
        circleBg: '#D9822B',
        miniIconColor: '#B45309',
        amountColor: isExpense ? Palette.error : '#1E8754',
        washTop: '#FEF3D6',
        washMid: '#FFF9EB',
        pillBg: '#FAE8BD',
        pillText: '#8A4F10',
        pillIcon: '#C97A1E',
      };
    }
    if (!isExpense) {
      return {
        id: 'income',
        circleBg: '#2FA36B',
        miniIconColor: '#1E8754',
        amountColor: '#1E8754',
        washTop: '#E3F8EE',
        washMid: '#F1FBF6',
        pillBg: '#D9F2E6',
        pillText: '#1D6B50',
        pillIcon: '#268C69',
      };
    }
    return {
      id: 'expense',
      circleBg: Palette.error,
      miniIconColor: Palette.error,
      amountColor: Palette.error,
      washTop: '#FDECEB',
      washMid: '#FEF6F5',
      pillBg: Palette.tintExpense,
      pillText: Palette.primaryActive,
      pillIcon: Palette.primary,
    };
  })();

  const heroPillLabel = depositTx
    ? depositTx.kind === 'place'
      ? 'Deposit Placement'
      : depositTx.kind === 'disburse'
        ? depositTx.isEarlyBreak
          ? 'Early Break Principal'
          : 'Deposit Principal'
        : 'Deposit Interest'
    : isInvestmentTrade
      ? isInvestmentSell
        ? 'Investment Sell'
        : 'Investment Buy'
      : isTransfer
        ? isCrossCurrency
          ? `Cross-Currency · ${fromCurrency} → ${toCurrency}`
          : 'Account Transfer'
        : currentTx.isLent
          ? currentTx.type === 'income'
            ? 'Borrowed Money'
            : 'Lent Money'
          : currentTx.category;

  const statusInfo = (() => {
    if (isArchived) return { label: 'Archived', color: Palette.muted };
    if (currentTx.isLent) {
      if (isLentSettled) return { label: 'Settled', color: '#1F7A54' };
      if (currentTx.lentStatus === 'partial') return { label: 'Partially Paid', color: '#B45309' };
      return { label: 'Unsettled', color: '#B45309' };
    }
    return { label: 'Completed', color: '#1F7A54' };
  })();

  const typeDisplayLabel = depositTx
    ? depositTx.kind === 'place'
      ? 'Place Deposit'
      : depositTx.kind === 'disburse'
        ? depositTx.isEarlyBreak
          ? 'Early Break Deposit'
          : 'Disburse Deposit'
        : 'Deposit Interest'
    : isInvestmentTrade
      ? isInvestmentSell
        ? 'Sell Investment'
        : 'Buy Investment'
      : isTransfer
        ? isCrossCurrency
          ? `Cross-Currency (${fromCurrency} → ${toCurrency})`
          : isExpense
            ? 'Transfer Out'
            : 'Transfer In'
        : currentTx.isLent
          ? currentTx.type === 'income'
            ? 'Borrowed Money'
            : 'Lent Money'
          : currentTx.lentParentTxId
            ? currentTx.type === 'expense'
              ? 'Debt Repayment'
              : 'Loan Repayment'
            : isExpense
              ? 'Expense'
              : 'Income';

  // Card 1: Core transaction summary rows (matches reference top card)
  const summaryRows: DetailRowItem[] = [
    {
      key: 'date',
      label: 'Date & Time',
      content: (
        <Text style={styles.detailValue}>
          {formatDateTime(currentTx.timestamp)}
        </Text>
      ),
    },
    {
      key: 'type',
      label: 'Type',
      content: (
        <Text style={styles.detailValue}>
          {typeDisplayLabel}
        </Text>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      content: (
        <Text style={[styles.detailValue, { color: statusInfo.color }]}>
          {statusInfo.label}
        </Text>
      ),
    },
  ];

  // Card 2: Account & Merchant / Payment details (matches reference second card for non-transfer)
  const channelRows: DetailRowItem[] = [];
  if (!isTransfer) {
    const assetDisplayName = depositTx
      ? depositTx.depositName
      : isInvestmentTrade
        ? currentTx.merchantName.replace(/^(Buy|Sell)\s+/i, '').trim() || currentTx.merchantName
        : currentTx.merchantName;

    channelRows.push({
      key: 'merchant',
      label: depositTx ? 'Deposit' : isInvestmentTrade ? 'Asset' : isExpense ? 'Merchant' : 'Source',
      content: (
        <Text style={styles.detailValue}>
          {assetDisplayName}
        </Text>
      ),
    });

    channelRows.push({
      key: 'account',
      label: isInvestmentTrade
        ? isInvestmentSell
          ? 'Received Into'
          : 'Paid From'
        : 'Account',
      content: (
        <View style={styles.detailValueInline}>
          <View style={styles.inlineIconOffset}>
            <AccountIcon type={currentWallet?.type} size={14} color={Palette.muted} />
          </View>
          <Text style={styles.detailValue}>
            {currentWalletName}
            {currentWallet ? ` (${currentWallet.currency})` : ''}
          </Text>
        </View>
      ),
    });

    if (resolvedPocketName) {
      channelRows.push({
        key: 'pocket',
        label: 'Pocket',
        content: (
          <Text style={styles.detailValue}>
            {resolvedPocketName}
          </Text>
        ),
      });
    }

    if (isInvestmentTrade && investmentQtyNotePart) {
      channelRows.push({
        key: 'investmentQty',
        label: 'Quantity',
        content: (
          <Text style={styles.detailValue}>
            {privacyMode ? '••••••' : investmentQtyNotePart.replace(/^Qty:\s*/i, '')}
          </Text>
        ),
      });
    }

    if (isInvestmentTrade && (investmentRateNotePart || resolvedExchangeRate > 0)) {
      const rateDisplay = investmentRateNotePart
        ? investmentRateNotePart.replace(/^Rate:\s*/i, '')
        : `1 USD = Rp ${resolvedExchangeRate.toLocaleString('id-ID')}`;
      channelRows.push({
        key: 'investmentRate',
        label: 'Exchange Rate',
        content: (
          <Text style={styles.detailValue}>
            {privacyMode ? '••••••' : rateDisplay}
          </Text>
        ),
      });
    }

    const displayChannel =
      depositTx && currentTx.paymentMethod === 'Investment'
        ? 'Time Deposit'
        : currentTx.paymentMethod;

    channelRows.push({
      key: 'paymentMethod',
      label: isInvestmentTrade ? 'Channel' : 'Payment Channel',
      content: (
        <View style={styles.detailValueInline}>
          <View style={styles.inlineIconOffset}>
            {depositTx && displayChannel === 'Time Deposit' ? (
              <ShieldCheck size={14} color={Palette.ink} />
            ) : (
              <PaymentMethodIcon method={displayChannel} size={14} color={Palette.ink} />
            )}
          </View>
          <Text style={styles.detailValue}>
            {displayChannel}
          </Text>
        </View>
      ),
    });

    if (currentTx.lentParentTxId) {
      channelRows.push({
        key: 'repaymentFor',
        label: 'Repayment For',
        content: (
          <View style={styles.detailValueStack}>
            <Text style={styles.detailValue}>
              {parentLentTx
                ? parentLentTx.merchantName
                : currentTx.type === 'expense'
                  ? 'Borrowed Debt Repayment'
                  : 'Original Loan Repayment'}
            </Text>
            {parentLentTx?.lentTo ? (
              <Text style={styles.detailSubValue}>
                {parentLentTx.type === 'income' ? 'Lender' : 'Borrower'}: {parentLentTx.lentTo}
              </Text>
            ) : null}
          </View>
        ),
      });
    }
  }

  // Receipt breakdown summary calculations
  const taxAmt = roundCurrencyAmount(currentTx.taxAmount || 0, currentTx.currency);
  const discountAmt = roundCurrencyAmount(currentTx.discountAmount || 0, currentTx.currency);
  const hasReceiptAdjustments = taxAmt > 0 || discountAmt > 0;
  const itemsSubtotal = roundCurrencyAmount(
    txItems.reduce((sum, it) => sum + (Number(it.totalPrice) || 0), 0),
    currentTx.currency
  );

  const canDuplicate =
    !isTransfer && !isInvestmentTrade && !currentTx.isLent && !currentTx.lentParentTxId;
  const archivedReasonText =
    currentTx.deletedWalletName ||
    currentTx.pairedDeletedWalletName ||
    pairedTransferTx?.deletedWalletName ||
    parentLentTx?.deletedWalletName ||
    hasArchivedRepaymentWallet
      ? 'Account deleted · View only'
      : 'Pocket deleted · View only';

  const topWashHeight = 310 + insets.top;
  const gradientId = `txDetailHeroWash_${heroTheme.id}`;
  const transferHeroLabel = (() => {
    if (!fromAccountName || !toAccountName) return 'Account';
    if (fromAccountName === toAccountName && (fromPocketLabel || toPocketLabel)) {
      return `${fromAccountName}: ${fromPocketLabel || 'Main'} → ${toPocketLabel || 'Main'}`;
    }
    return `${fromAccountName} → ${toAccountName}`;
  })();

  return (
    <>
    <BottomSheetModal
      visible={!!tx}
      onClose={onClose}
      fullPage={true}
      presentation="push"
      sheetStyle={styles.fullPageCanvas}
    >
      {/* Ambient Pastel Gradient Wash fading cleanly into white */}
      <View
        pointerEvents="none"
        style={[styles.topGradientContainer, { height: topWashHeight }]}
      >
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={heroTheme.washTop} stopOpacity="1" />
              <Stop offset="0.6" stopColor={heroTheme.washMid} stopOpacity="0.72" />
              <Stop offset="1" stopColor={Palette.white} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </View>

      {/* Floating Top Bar */}
      <View style={[styles.topNavBar, { paddingTop: insets.top + 10 }]}>
        <TouchableOpacity
          style={styles.navCircleBtn}
          onPress={() => {
            AppHaptics.light();
            onClose();
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={19} color={Palette.ink} strokeWidth={2.1} />
        </TouchableOpacity>

        {isArchived ? (
          <View style={styles.archivedHeaderPill}>
            <Lock size={11} color={Palette.muted} />
            <Text style={styles.archivedHeaderPillText}>Archived</Text>
          </View>
        ) : (
          <View style={styles.navSpacer} />
        )}
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Centered Circular Hero (Reference Style) */}
        <View style={styles.heroSection}>
          <View style={styles.heroCircleWrap}>
            <View
              style={[
                styles.heroMainCircle,
                {
                  backgroundColor: heroTheme.circleBg,
                  shadowColor: heroTheme.circleBg,
                },
              ]}
            >
              {depositTx ? (
                <ShieldCheck size={27} color={Palette.white} strokeWidth={2.1} />
              ) : isInvestmentTrade ? (
                <TrendingUp size={28} color={Palette.white} strokeWidth={2.1} />
              ) : isTransfer ? (
                <ArrowLeftRight size={28} color={Palette.white} strokeWidth={2.1} />
              ) : isExpense ? (
                <ArrowUp size={30} color={Palette.white} strokeWidth={2.2} />
              ) : (
                <ArrowDown size={30} color={Palette.white} strokeWidth={2.2} />
              )}
            </View>
            <View style={styles.heroMiniBadge}>
              {currentTx.isLent ? (
                <HandCoins size={13} color={heroTheme.miniIconColor} strokeWidth={2.2} />
              ) : (
                <AccountIcon
                  type={currentWallet?.type}
                  size={13}
                  color={heroTheme.miniIconColor}
                />
              )}
            </View>
          </View>

          <Text style={styles.heroViaText}>
            {isTransfer ? (
              <>
                Transfer{' '}
                <Text style={styles.heroViaBold}>{transferHeroLabel}</Text>
              </>
            ) : (
              <>
                {isExpense ? 'Paid via ' : 'Received in '}
                <Text style={styles.heroViaBold}>{currentWalletName}</Text>
              </>
            )}
          </Text>

          <Text
            style={[
              styles.heroAmount,
              { color: heroTheme.amountColor },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.62}
          >
            {privacyMode
              ? '••••••'
              : isTransfer
                ? formatCurrency(Math.abs(currentTx.amount), currentTx.currency, false)
                : `${isExpense ? '-' : '+'}${formatCurrency(Math.abs(currentTx.amount), currentTx.currency, false)}`}
          </Text>

          <View
            style={[
              styles.categoryHeroPill,
              { backgroundColor: heroTheme.pillBg },
            ]}
          >
            {depositTx ? (
              <ShieldCheck size={14} color={heroTheme.pillIcon} />
            ) : isInvestmentTrade ? (
              <TrendingUp size={14} color={heroTheme.pillIcon} />
            ) : isTransfer ? (
              <ArrowLeftRight size={14} color={heroTheme.pillIcon} />
            ) : currentTx.isLent ? (
              <HandCoins size={14} color={heroTheme.pillIcon} />
            ) : (
              <CategoryIcon
                name={currentCategoryIcon}
                size={14}
                color={heroTheme.pillIcon}
              />
            )}
            <Text
              style={[styles.categoryHeroPillText, { color: heroTheme.pillText }]}
            >
              {heroPillLabel}
            </Text>
          </View>
        </View>

        {/* 2. Card 1: Core Summary Details (Date, Type, Status) */}
        <View style={styles.softCard}>
          {summaryRows.map((row) => (
            <View key={row.key} style={styles.kvRow}>
              <Text style={styles.kvLabel}>{row.label}</Text>
              <View style={styles.kvValueWrap}>{row.content}</View>
            </View>
          ))}
        </View>

        {/* 3. Card 2: Account & Payment Channel (Normal) OR Unified Transfer Route + FX (Transfer) */}
        {isTransfer ? (
          <View style={styles.softCardPadded}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardHeaderLabel}>Transfer Route</Text>
              {isCrossCurrency ? (
                <View style={styles.fxMiniPill}>
                  <Text style={styles.fxMiniPillText}>
                    {fromCurrency} → {toCurrency}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Step 1: Source */}
            <View style={styles.routeStep}>
              <View style={[styles.routeIconBox, { backgroundColor: Palette.tintExpense }]}>
                <AccountIcon type={fromWallet?.type} size={17} color={Palette.primary} />
              </View>
              <View style={styles.routeInfo}>
                <Text style={styles.routeRole}>From</Text>
                <Text style={styles.routeName}>
                  {fromAccountName || 'Source Account'}
                </Text>
                <Text style={styles.routeMeta}>
                  {fromWallet ? `${fromWallet.type} · ${fromWallet.currency}` : 'Account'}
                  {fromWallet?.accountNumber ? ` · ${fromWallet.accountNumber}` : ''}
                </Text>
                {fromPocketLabel ? (
                  <Text style={styles.routePocketText}>
                    Pocket: {fromPocketLabel}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Compact Connector */}
            <View style={styles.connectorRow}>
              <View style={styles.connectorTrack}>
                <View style={styles.connectorLine} />
                <View style={styles.connectorArrowPill}>
                  <ArrowDown size={10} color={Palette.muted} />
                </View>
                <View style={styles.connectorLine} />
              </View>
            </View>

            {/* Step 2: Destination */}
            <View style={styles.routeStep}>
              <View style={[styles.routeIconBox, { backgroundColor: Palette.tintIncome }]}>
                <AccountIcon type={toWallet?.type} size={17} color={Palette.accentTeal} />
              </View>
              <View style={styles.routeInfo}>
                <Text style={styles.routeRole}>To</Text>
                <Text style={styles.routeName}>
                  {toAccountName || 'Destination Account'}
                </Text>
                <Text style={styles.routeMeta}>
                  {toWallet ? `${toWallet.type} · ${toWallet.currency}` : 'Account'}
                  {toWallet?.accountNumber ? ` · ${toWallet.accountNumber}` : ''}
                </Text>
                {toPocketLabel ? (
                  <Text style={styles.routePocketText}>
                    Pocket: {toPocketLabel}
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Inline FX Conversion Summary inside the same Transfer Card */}
            {isCrossCurrency && (
              <View style={styles.embeddedFxSection}>
                {fromTransferAmount !== null && toTransferAmount !== null ? (
                  <View style={styles.conversionAmountsBox}>
                    <View style={styles.conversionAmountCol}>
                      <Text style={styles.conversionAmountLabel}>Sent ({fromCurrency})</Text>
                      <Text
                        style={styles.conversionAmountFrom}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {formatCurrency(fromTransferAmount, fromCurrency, privacyMode)}
                      </Text>
                    </View>

                    <View style={styles.conversionArrowCircle}>
                      <ArrowRight size={13} color={Palette.muted} />
                    </View>

                    <View style={[styles.conversionAmountCol, { alignItems: 'flex-end' }]}>
                      <Text style={styles.conversionAmountLabel}>Received ({toCurrency})</Text>
                      <Text
                        style={styles.conversionAmountTo}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {formatCurrency(toTransferAmount, toCurrency, privacyMode)}
                      </Text>
                    </View>
                  </View>
                ) : null}

                {resolvedExchangeRate > 0 ? (
                  <View style={styles.conversionRateRow}>
                    <Text style={styles.conversionRateLabel}>Exchange Rate</Text>
                    <Text style={styles.conversionRateValue}>
                      {privacyMode
                        ? '••••••'
                        : `1 USD = Rp ${resolvedExchangeRate.toLocaleString('id-ID')}`}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </View>
        ) : (
          <View style={styles.softCard}>
            {channelRows.map((row) => (
              <View key={row.key} style={styles.kvRow}>
                <Text style={styles.kvLabel}>{row.label}</Text>
                <View style={styles.kvValueWrap}>{row.content}</View>
              </View>
            ))}
          </View>
        )}

        {/* 4. Dedicated Standalone Notes Card */}
        {cleanDisplayNotes ? (
          <View style={styles.softCardPadded}>
            <View style={styles.notesCardHeader}>
              <FileText size={13} color={Palette.muted} style={{ marginRight: 6 }} />
              <Text style={styles.cardHeaderLabel}>Notes</Text>
            </View>
            <Text style={styles.notesCardText}>{cleanDisplayNotes}</Text>
          </View>
        ) : null}

        {/* 5. Unified Lent / Borrowed + Progress Bar + Repayment History Card */}
        {currentTx.isLent ? (
          <View style={styles.softCardPadded}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.lentTitleRow}>
                <HandCoins size={15} color={Palette.accentAmber} style={{ marginRight: 6 }} />
                <Text style={styles.cardHeaderTitle}>
                  {currentTx.type === 'income' ? 'Borrowed Money' : 'Lent Money'}
                </Text>
              </View>
              <View
                style={[
                  styles.lentStatusBadge,
                  isLentSettled && styles.lentStatusBadgeSettled,
                ]}
              >
                <Text
                  style={[
                    styles.lentStatusText,
                    isLentSettled && styles.lentStatusTextSettled,
                  ]}
                >
                  {isLentSettled
                    ? 'Settled'
                    : currentTx.lentStatus === 'partial'
                      ? 'Partially Paid'
                      : 'Unsettled'}
                </Text>
              </View>
            </View>

            <View style={styles.lentPartyRow}>
              <Text style={styles.kvLabel}>
                {currentTx.type === 'income' ? 'Lender' : 'Borrower'}
              </Text>
              <Text style={styles.lentPartyName}>
                {currentTx.lentTo?.trim() || currentTx.merchantName}
              </Text>
            </View>

            <View style={styles.lentProgressBlock}>
              <View style={styles.lentProgressTrack}>
                <View
                  style={[
                    styles.lentProgressFill,
                    {
                      width: privacyMode ? '0%' : `${lentProgressPct}%`,
                      backgroundColor: isLentSettled ? Palette.success : Palette.accentAmber,
                    },
                  ]}
                />
              </View>
              <Text style={styles.lentProgressPct}>
                {privacyMode ? '••% settled' : `${lentProgressPct}% settled`}
              </Text>
            </View>

            <View style={styles.lentMetricsBox}>
              <View style={styles.lentMetricCol}>
                <Text style={styles.lentMetricLabel}>Repaid</Text>
                <Text
                  style={[styles.lentMetricValue, { color: '#1F7A54' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatCurrency(lentRepaidAmt, currentTx.currency, privacyMode)}
                </Text>
              </View>

              <View style={styles.lentMetricsDivider} />

              <View style={[styles.lentMetricCol, { alignItems: 'flex-end' }]}>
                <Text style={styles.lentMetricLabel}>Remaining</Text>
                <Text
                  style={[
                    styles.lentMetricValue,
                    { color: isLentSettled ? '#1F7A54' : '#B45309' },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatCurrency(lentRemainingAmt, currentTx.currency, privacyMode)}
                </Text>
              </View>
            </View>

            {!isLentSettled && !isArchived && onRecordRepayment ? (
              <TouchableOpacity
                style={styles.recordRepaymentBtn}
                onPress={() => {
                  AppHaptics.light();
                  onRecordRepayment(currentTx);
                }}
                activeOpacity={0.82}
              >
                <HandCoins size={15} color={Palette.white} style={{ marginRight: 6 }} />
                <Text style={styles.recordRepaymentBtnText}>
                  {currentTx.type === 'income' ? 'Pay Back Debt' : 'Record Repayment'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {repayments.length > 0 ? (
              <View style={styles.embeddedRepaymentsSection}>
                <Text style={styles.embeddedSectionLabel}>
                  Repayment History ({repayments.length})
                </Text>
                {repayments.map((rp, idx) => {
                  const isDebtPayment = rp.type === 'expense';
                  const rpArchived = Boolean(
                    isArchived || rp.deletedWalletName || rp.deletedPocketName
                  );
                  const rpFormatted = privacyMode
                    ? '••••••'
                    : `${isDebtPayment ? '-' : '+'}${formatCurrency(
                        rp.amount,
                        rp.currency,
                        false
                      )}`;
                  const isLastRp = idx === repayments.length - 1;
                  return (
                    <TouchableOpacity
                      key={rp.id}
                      style={[
                        styles.repaymentRow,
                        !isLastRp && styles.repaymentRowBorder,
                      ]}
                      onPress={() => {
                        if (!rpArchived) {
                          AppHaptics.light();
                          onEdit(rp);
                        }
                      }}
                      disabled={rpArchived}
                      activeOpacity={rpArchived ? 1 : 0.7}
                      accessibilityRole="button"
                      accessibilityLabel={
                        privacyMode
                          ? 'Repayment, amount hidden'
                          : `Repayment of ${formatCurrency(rp.amount, rp.currency, false)}`
                      }
                    >
                      <View style={styles.repaymentIconBox}>
                        <CheckCircle2 size={14} color={Palette.success} />
                      </View>
                      <View style={styles.repaymentInfo}>
                        <Text style={styles.repaymentDate}>
                          {formatDateTime(rp.timestamp)}
                        </Text>
                        {rp.notes ? (
                          <Text style={styles.repaymentNotes}>
                            {rp.notes}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.repaymentAmountWrap}>
                        <Text
                          style={[
                            styles.repaymentAmount,
                            { color: isDebtPayment ? Palette.error : '#1F7A54' },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {rpFormatted}
                        </Text>
                        {!rpArchived ? (
                          <ChevronRight
                            size={14}
                            color={Palette.mutedSoft}
                            style={{ marginLeft: 4 }}
                          />
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 6. Unified Receipt Items Breakdown Card (+ Tax / Discount if present) */}
        {(txItems.length > 0 || hasReceiptAdjustments) && (
          <View style={styles.softCardPadded}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardHeaderLabel}>Receipt Breakdown</Text>
              {txItems.length > 0 ? (
                <View style={styles.countPill}>
                  <Text style={styles.countPillText}>
                    {txItems.length} {txItems.length === 1 ? 'item' : 'items'}
                  </Text>
                </View>
              ) : null}
            </View>

            {txItems.map((it, idx) => {
              const isLastItem = idx === txItems.length - 1;
              return (
                <View
                  key={it.id}
                  style={[styles.receiptItemRow, !isLastItem && styles.receiptItemRowBorder]}
                >
                  <View style={styles.receiptItemLeft}>
                    <Text style={styles.receiptItemName}>{it.name}</Text>
                    <Text style={styles.receiptItemQty}>
                      {it.quantity} × {formatCurrency(it.unitPrice, currentTx.currency, privacyMode)}
                    </Text>
                  </View>
                  <Text style={styles.receiptItemTotal}>
                    {formatCurrency(it.totalPrice, currentTx.currency, privacyMode)}
                  </Text>
                </View>
              );
            })}

            {hasReceiptAdjustments ? (
              <View
                style={[
                  styles.receiptSummaryBlock,
                  txItems.length === 0 && { borderTopWidth: 0, marginTop: 0, paddingTop: 0 },
                ]}
              >
                {txItems.length > 0 ? (
                  <View style={styles.receiptSummaryRow}>
                    <Text style={styles.receiptSummaryLabel}>Subtotal</Text>
                    <Text style={styles.receiptSummaryValue}>
                      {formatCurrency(itemsSubtotal, currentTx.currency, privacyMode)}
                    </Text>
                  </View>
                ) : null}
                {taxAmt > 0 ? (
                  <View style={styles.receiptSummaryRow}>
                    <Text style={styles.receiptSummaryLabel}>Tax</Text>
                    <Text style={styles.receiptSummaryValue}>
                      {formatCurrency(taxAmt, currentTx.currency, privacyMode)}
                    </Text>
                  </View>
                ) : null}
                {discountAmt > 0 ? (
                  <View style={styles.receiptSummaryRow}>
                    <Text style={styles.receiptSummaryLabel}>Discount</Text>
                    <Text style={[styles.receiptSummaryValue, { color: '#1F7A54' }]}>
                      {privacyMode
                        ? '••••••'
                        : `- ${formatCurrency(discountAmt, currentTx.currency, false)}`}
                    </Text>
                  </View>
                ) : null}
                <View style={[styles.receiptSummaryRow, styles.receiptGrandTotalRow]}>
                  <Text style={styles.receiptGrandTotalLabel}>Total</Text>
                  <Text style={styles.receiptGrandTotalValue}>
                    {formatCurrency(Math.abs(currentTx.amount), currentTx.currency, privacyMode)}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        )}

        {/* 7. Saved Receipt Photo Attachment */}
        {safeReceiptUri ? (
          <View style={styles.softCardPadded}>
            <View style={[styles.cardHeaderRow, { marginBottom: 10 }]}>
              <View style={styles.lentTitleRow}>
                <ImageIcon size={14} color={Palette.primary} style={{ marginRight: 6 }} />
                <Text style={styles.cardHeaderLabel}>Receipt Photo</Text>
              </View>
              {!isArchived && onRemoveReceiptPhoto ? (
                <TouchableOpacity
                  onPress={() => {
                    AppHaptics.light();
                    onRemoveReceiptPhoto(currentTx.id);
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.removePhotoText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.photoPreviewWrap}
              onPress={() => {
                AppHaptics.light();
                setPhotoViewerVisible(true);
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="View full receipt photo"
            >
              <Image
                source={{ uri: safeReceiptUri }}
                style={styles.photoPreviewImg}
                resizeMode="cover"
              />
              <View style={styles.photoZoomBadge}>
                <Maximize2 size={11} color={Palette.white} />
                <Text style={styles.photoZoomBadgeText}>View</Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>

      {/* 8. Sticky Bottom Action Bar (Edit + Duplicate + Delete Icon) */}
      <View
        style={[
          styles.stickyFooter,
          { paddingBottom: Math.max(insets.bottom, 18) },
        ]}
      >
        {isArchived ? (
          <View style={styles.archivedNoticeBox}>
            <Lock size={14} color={Palette.muted} />
            <Text style={styles.archivedNoticeText}>{archivedReasonText}</Text>
          </View>
        ) : isInvestmentTrade ? (
          <View style={styles.footerActionsRow}>
            <View style={[styles.archivedNoticeBox, { flex: 1, height: 50 }]}>
              <TrendingUp size={14} color={Palette.muted} />
              <Text style={styles.archivedNoticeText} numberOfLines={1}>
                Manage holding in Portfolio
              </Text>
            </View>

            <TouchableOpacity
              style={styles.deleteIconBtn}
              onPress={() => {
                AppHaptics.light();
                onDelete(currentTx);
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Delete investment entry"
            >
              <Trash2 size={18} color={Palette.error} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.footerActionsRow}>
            <TouchableOpacity
              style={[styles.editBtn, canDuplicate ? { flex: 1.2 } : { flex: 1 }]}
              onPress={() => {
                AppHaptics.light();
                onEdit(currentTx);
              }}
              activeOpacity={0.84}
              accessibilityRole="button"
              accessibilityLabel={isTransfer ? 'Edit transfer' : 'Edit transaction'}
            >
              <Pencil size={15} color={Palette.white} style={{ marginRight: 7 }} />
              <Text style={styles.editText}>
                {isTransfer ? 'Edit Transfer' : 'Edit'}
              </Text>
            </TouchableOpacity>

            {canDuplicate ? (
              <TouchableOpacity
                style={styles.duplicateBtn}
                onPress={() => {
                  AppHaptics.light();
                  onDuplicate(currentTx);
                }}
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel="Duplicate transaction"
              >
                <Copy size={15} color={Palette.primary} style={{ marginRight: 6 }} />
                <Text style={styles.duplicateText}>Duplicate</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.deleteIconBtn}
              onPress={() => {
                AppHaptics.light();
                onDelete(currentTx);
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={isTransfer ? 'Delete transfer' : 'Delete transaction'}
            >
              <Trash2 size={18} color={Palette.error} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    </BottomSheetModal>

    {/* Fullscreen Receipt Photo Lightbox (sibling of BottomSheetModal so FrozenContent never traps it open) */}
    {safeReceiptUri ? (
      <OverlayPortal id={photoViewerOverlayId} active={photoViewerVisible && !!tx}>
        <View
          accessibilityViewIsModal={photoViewerVisible && !!tx}
          style={styles.photoLightboxBackdrop}
        >
          <TouchableOpacity
            style={[
              styles.photoLightboxCloseBtn,
              { top: Math.max(insets.top, 20) + 10 },
            ]}
            onPress={() => setPhotoViewerVisible(false)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Close receipt viewer"
          >
            <X size={20} color={Palette.white} />
          </TouchableOpacity>
          <Image
            source={{ uri: safeReceiptUri }}
            style={styles.photoLightboxImg}
            resizeMode="contain"
          />
        </View>
      </OverlayPortal>
    ) : null}
    </>
  );
};

const SOFT_SURFACE = '#F6F5F2';

const styles = StyleSheet.create({
  fullPageCanvas: {
    backgroundColor: Palette.white,
    paddingTop: 0,
  },
  topGradientContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  navCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(20, 20, 19, 0.06)',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  navSpacer: {
    width: 40,
    height: 40,
  },
  archivedHeaderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  archivedHeaderPillText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 24,
  },

  // 1. Centered Circular Hero (Reference Style)
  heroSection: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 24,
  },
  heroCircleWrap: {
    position: 'relative',
    width: 82,
    height: 82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMainCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 12,
    elevation: 5,
  },
  heroMiniBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Palette.white,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  heroViaText: {
    ...Typography.body,
    fontSize: 13.5,
    color: Palette.muted,
    marginTop: 14,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  heroViaBold: {
    fontWeight: '700',
    color: Palette.ink,
  },
  heroAmount: {
    ...Typography.display,
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.9,
    marginTop: 4,
    textAlign: 'center',
    maxWidth: '100%',
  },
  categoryHeroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    maxWidth: '88%',
  },
  categoryHeroPillText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },

  // 2. Stacked Soft-Surface Detail Cards (Reference Style)
  softCard: {
    backgroundColor: SOFT_SURFACE,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 8,
    marginBottom: 12,
  },
  softCardPadded: {
    backgroundColor: SOFT_SURFACE,
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 9,
    gap: 12,
  },
  kvLabel: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    flexShrink: 0,
    paddingTop: 1,
  },
  kvValueWrap: {
    flex: 1,
    alignItems: 'flex-end',
  },
  detailValueInline: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    gap: 6,
    maxWidth: '100%',
  },
  inlineIconOffset: {
    marginTop: 3,
    flexShrink: 0,
  },
  detailValueStack: {
    alignItems: 'flex-end',
    maxWidth: '100%',
  },
  detailValue: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    textAlign: 'right',
    flexShrink: 1,
  },
  detailSubValue: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
    textAlign: 'right',
  },

  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cardHeaderLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
  },
  cardHeaderTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },

  // 3. Transfer Route & Conversion
  fxMiniPill: {
    backgroundColor: Palette.tintInfo,
    borderWidth: 1,
    borderColor: Palette.tintInfoBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  fxMiniPillText: {
    ...Typography.code,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#2563EB',
  },
  routeStep: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  routeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  routeInfo: {
    flex: 1,
  },
  routeRole: {
    ...Typography.label,
    fontSize: 10,
    color: Palette.muted,
    marginBottom: 1,
  },
  routeName: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  routeMeta: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 1,
  },
  routePocketText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.primary,
    marginTop: 2,
  },
  connectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 9,
    marginVertical: 2,
  },
  connectorTrack: {
    width: 18,
    alignItems: 'center',
  },
  connectorLine: {
    width: 1.5,
    height: 6,
    backgroundColor: Palette.hairline,
  },
  connectorArrowPill: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 1,
  },
  embeddedFxSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  conversionAmountsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.white,
    borderRadius: 12,
    padding: 12,
  },
  conversionAmountCol: {
    flex: 1,
  },
  conversionAmountLabel: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginBottom: 2,
  },
  conversionAmountFrom: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },
  conversionAmountTo: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: '#1F7A54',
  },
  conversionArrowCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SOFT_SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 8,
  },
  conversionRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  conversionRateLabel: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  conversionRateValue: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.ink,
  },

  // 4. Standalone Notes Card
  notesCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  notesCardText: {
    ...Typography.body,
    fontSize: 13.5,
    color: Palette.bodyStrong,
    lineHeight: 20,
  },

  // 5. Unified Lent / Borrowed + Progress + Repayment History
  lentTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  lentStatusBadge: {
    backgroundColor: Palette.tintWarning,
    borderColor: Palette.tintWarningBorder,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  lentStatusBadgeSettled: {
    backgroundColor: Palette.tintIncome,
    borderColor: Palette.tintIncomeBorder,
  },
  lentStatusText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  lentStatusTextSettled: {
    color: '#2B7A6B',
  },
  lentPartyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  lentPartyName: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  lentProgressBlock: {
    marginBottom: 12,
  },
  lentProgressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.white,
    overflow: 'hidden',
    marginBottom: 5,
  },
  lentProgressFill: {
    height: '100%',
    borderRadius: 3,
  },
  lentProgressPct: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    textAlign: 'right',
  },
  lentMetricsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 12,
    padding: 12,
  },
  lentMetricCol: {
    flex: 1,
  },
  lentMetricsDivider: {
    width: 1,
    height: 28,
    backgroundColor: Palette.hairline,
    marginHorizontal: 12,
  },
  lentMetricLabel: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginBottom: 2,
  },
  lentMetricValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
  },
  recordRepaymentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 12,
    paddingVertical: 11,
    marginTop: 12,
  },
  recordRepaymentBtnText: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.white,
  },
  embeddedRepaymentsSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  embeddedSectionLabel: {
    ...Typography.label,
    fontSize: 10.5,
    color: Palette.muted,
    marginBottom: 4,
  },
  repaymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  repaymentRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  repaymentIconBox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: Palette.tintIncome,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  repaymentInfo: {
    flex: 1,
    paddingRight: 8,
  },
  repaymentDate: {
    ...Typography.body,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  repaymentNotes: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  repaymentAmountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    maxWidth: '50%',
  },
  repaymentAmount: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
  },

  // 6. Receipt Breakdown
  countPill: {
    backgroundColor: Palette.white,
    paddingHorizontal: 9,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  countPillText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
  },
  receiptItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  receiptItemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  receiptItemLeft: {
    flex: 1,
    paddingRight: 10,
  },
  receiptItemName: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  receiptItemQty: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  receiptItemTotal: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  receiptSummaryBlock: {
    borderTopWidth: 1,
    borderTopColor: Palette.hairline,
    paddingTop: 10,
    marginTop: 4,
    gap: 5,
  },
  receiptSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptSummaryLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
  },
  receiptSummaryValue: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.bodyStrong,
  },
  receiptGrandTotalRow: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  receiptGrandTotalLabel: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  receiptGrandTotalValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },

  // 7. Receipt Photo
  removePhotoText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.error,
  },
  photoPreviewWrap: {
    position: 'relative',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: Palette.white,
  },
  photoPreviewImg: {
    width: '100%',
    height: 170,
  },
  photoZoomBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(20, 20, 19, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  photoZoomBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.white,
  },
  photoLightboxBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  photoLightboxCloseBtn: {
    position: 'absolute',
    right: 18,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  photoLightboxImg: {
    width: '100%',
    height: '82%',
  },

  // 8. Sticky Bottom Action Bar
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: Palette.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairlineSoft,
  },
  footerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  editBtn: {
    height: 50,
    borderRadius: 15,
    backgroundColor: Palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.white,
  },
  duplicateBtn: {
    flex: 1,
    height: 50,
    borderRadius: 15,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duplicateText: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.primary,
  },
  deleteIconBtn: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: '#FDF2F2',
    borderWidth: 1,
    borderColor: '#FADBD8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  archivedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    backgroundColor: SOFT_SURFACE,
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  archivedNoticeText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
    lineHeight: 17,
  },
});
