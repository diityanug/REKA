import React from 'react';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Palette } from '../theme/tokens';

type MciGlyphName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

function resolvePaymentGlyph(method?: string): MciGlyphName {
  const m = (method || '').trim().toLowerCase();
  if (m.includes('qris') || m.includes('qr')) return 'qrcode-scan';
  if (m.includes('virtual') || m.includes('briva') || /\bva\b/.test(m)) {
    return 'receipt-text-outline';
  }
  if (m.includes('transfer')) return 'bank-transfer';
  if (m.includes('credit')) return 'credit-card-chip-outline';
  if (m.includes('debit')) return 'credit-card-outline';
  if (
    m.includes('wallet') ||
    m.includes('gopay') ||
    m.includes('ovo') ||
    m.includes('dana') ||
    m.includes('shopee') ||
    m.includes('spay') ||
    m.includes('linkaja')
  ) {
    return 'wallet-outline';
  }
  if (m.includes('cash') || m.includes('tunai')) return 'cash-multiple';
  if (
    m.includes('e-money') ||
    m.includes('emoney') ||
    m.includes('flazz') ||
    m.includes('tapcash') ||
    m.includes('brizzi') ||
    m.includes('etoll') ||
    m.includes('e-toll') ||
    m.includes('toll') ||
    m.includes('jaklingko')
  ) {
    return 'contactless-payment';
  }
  if (m.includes('deposit')) return 'shield-check-outline';
  if (m.includes('invest') || m.includes('portfolio')) return 'chart-line';
  return 'dots-horizontal-circle-outline';
}

interface PaymentMethodIconProps {
  method?: string;
  size?: number;
  color?: string;
}

export const PaymentMethodIcon: React.FC<PaymentMethodIconProps> = ({
  method,
  size = 16,
  color = Palette.ink,
}) => {
  return (
    <MaterialCommunityIcons
      name={resolvePaymentGlyph(method)}
      size={size}
      color={color}
    />
  );
};
