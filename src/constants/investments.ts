import {
  Briefcase,
  Coins,
  Gem,
  Globe,
  Landmark,
  PieChart,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react-native';
import { InvestmentAssetType } from '../types';

export interface InvestmentTypeMeta {
  type: InvestmentAssetType;
  label: string;
  shortLabel: string;
  color: string;
  tintBg: string;
  Icon: typeof Gem;
  defaultUnit: string;
}

export const INVESTMENT_TYPES: InvestmentTypeMeta[] = [
  {
    type: 'gold',
    label: 'Gold',
    shortLabel: 'Gold',
    color: '#9A4409',
    tintBg: '#FFFBEB',
    Icon: Gem,
    defaultUnit: 'g',
  },
  {
    type: 'mutual_fund',
    label: 'Mutual Fund (RDPU)',
    shortLabel: 'Mutual Fund',
    color: '#0F766E',
    tintBg: '#EBF7F4',
    Icon: PieChart,
    defaultUnit: 'units',
  },
  {
    type: 'bonds',
    label: 'Bonds / SBN',
    shortLabel: 'Bonds',
    color: '#1D4ED8',
    tintBg: '#EDF5FF',
    Icon: Landmark,
    defaultUnit: 'units',
  },
  {
    type: 'stocks',
    label: 'Stocks',
    shortLabel: 'Stocks',
    color: '#B0492C',
    tintBg: '#FDF0ED',
    Icon: TrendingUp,
    defaultUnit: 'lots',
  },
  {
    type: 'deposit',
    label: 'Time Deposit',
    shortLabel: 'Deposit',
    color: '#4338CA',
    tintBg: '#EEF2FF',
    Icon: ShieldCheck,
    defaultUnit: '',
  },
  {
    type: 'crypto',
    label: 'Crypto',
    shortLabel: 'Crypto',
    color: '#7E22CE',
    tintBg: '#FAF5FF',
    Icon: Coins,
    defaultUnit: '',
  },
  {
    type: 'fx',
    label: 'Foreign Currency',
    shortLabel: 'FX',
    color: '#0F766E',
    tintBg: '#EBF7F4',
    Icon: Globe,
    defaultUnit: 'USD',
  },
  {
    type: 'other',
    label: 'Other',
    shortLabel: 'Other',
    color: '#5C5A54',
    tintBg: '#F5F0E8',
    Icon: Briefcase,
    defaultUnit: '',
  },
];

export const INVESTMENT_ONLY_TYPES: InvestmentTypeMeta[] = INVESTMENT_TYPES.filter(
  (item) => item.type !== 'fx' && item.type !== 'deposit'
);

export const INVESTMENT_TYPE_META: Record<InvestmentAssetType, InvestmentTypeMeta> =
  INVESTMENT_TYPES.reduce((acc, item) => {
    acc[item.type] = item;
    return acc;
  }, {} as Record<InvestmentAssetType, InvestmentTypeMeta>);

export function getInvestmentTypeMeta(type: string | undefined): InvestmentTypeMeta {
  if (type && type in INVESTMENT_TYPE_META) {
    return INVESTMENT_TYPE_META[type as InvestmentAssetType];
  }
  return INVESTMENT_TYPE_META.other;
}
