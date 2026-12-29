import React, { useId } from 'react';
import { View, Text, Image, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Path,
  Circle,
  Line,
} from 'react-native-svg';
import { CreditCard } from 'lucide-react-native';
import { FontFamily, Typography } from '../theme/tokens';
import { Wallet } from '../types';
import { resolveCardSkin, CardSkinConfig, CardScheme } from '../constants/cardSkins';
import { CARD_SKIN_ASSETS } from '../constants/cardSkinAssets';
import { CardBrandArtwork } from './CardBrandArtwork';
import { CardBrandLogo } from './CardBrandLogo';
import { formatCurrency } from '../utils/formatters';

export const CARD_ASPECT_RATIO = 1.586; // ISO/IEC 7810 ID-1 upright ratio

interface WalletCardVisualProps {
  wallet: Pick<
    Wallet,
    'id' | 'name' | 'type' | 'balance' | 'currency' | 'color' | 'accountNumber' | 'cardSkin'
  >;
  width: number;
  privacyMode: boolean;
  skinOverride?: CardSkinConfig;
  style?: StyleProp<ViewStyle>;
}

function maskAccountPrefix(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'main') return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 4) return `•••• ${digits.slice(-4)}`;
  return trimmed;
}

function renderContactlessWave(color: string, size = 15) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8.5 16.5C10.2 14.2 10.2 9.8 8.5 7.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeOpacity={0.85}
      />
      <Path
        d="M12.2 18.8C14.7 15.1 14.7 8.9 12.2 5.2"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeOpacity={0.85}
      />
      <Path
        d="M15.9 21C19.2 16 19.2 8 15.9 3"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeOpacity={0.85}
      />
    </Svg>
  );
}

function renderSchemeEmblem(scheme: CardScheme, skin: CardSkinConfig) {
  if (scheme === 'mastercard') {
    return (
      <Svg width={30} height={19} viewBox="0 0 52 32">
        <Circle cx={19} cy={16} r={13.5} fill="#EB001B" />
        <Circle cx={33} cy={16} r={13.5} fill="#F79E1B" />
        <Path
          d="M 26 4.46 A 13.5 13.5 0 0 1 26 27.54 A 13.5 13.5 0 0 1 26 4.46 Z"
          fill="#FF5F00"
        />
      </Svg>
    );
  }
  if (scheme === 'visa') {
    return (
      <Svg width={38} height={12} viewBox="0 0 64 21" fill="none">
        {/* Authentic VISA italic wordmark with signature top-left V wing */}
        <Path
          d="M 0.4 1.6 L 9.8 1.6 C 10.6 1.6, 11.2 2.1, 11.5 2.9 L 13.7 13.6 L 18.8 1.6 L 24.4 1.6 L 15.8 19.6 L 10.4 19.6 L 5.6 5.2 C 4.2 4.1, 2.2 3.3, 0.2 2.9 Z"
          fill={skin.primaryText}
        />
        <Path
          d="M 26.8 1.6 L 32.0 1.6 L 28.6 19.6 L 23.4 19.6 Z"
          fill={skin.primaryText}
        />
        <Path
          d="M 45.8 2.2 L 44.8 6.4 C 43.2 5.6, 41.4 5.2, 39.8 5.2 C 38.0 5.2, 37.0 5.8, 36.8 6.8 C 36.6 7.8, 37.8 8.4, 39.9 9.2 C 43.2 10.5, 45.2 12.1, 44.6 15.2 C 43.9 18.6, 40.6 20.0, 36.2 20.0 C 33.8 20.0, 31.6 19.4, 30.2 18.7 L 31.3 14.3 C 32.9 15.2, 34.8 15.8, 36.8 15.8 C 38.6 15.8, 39.7 15.2, 39.9 14.1 C 40.1 13.1, 39.2 12.4, 37.1 11.6 C 33.9 10.4, 31.8 8.9, 32.4 5.9 C 33.1 2.5, 36.4 1.2, 40.5 1.2 C 42.8 1.2, 44.5 1.6, 45.8 2.2 Z"
          fill={skin.primaryText}
        />
        <Path
          d="M 55.2 1.6 L 60.4 1.6 L 63.4 19.6 L 58.4 19.6 L 57.9 16.4 L 51.3 16.4 L 49.9 19.6 L 44.6 19.6 L 55.2 1.6 Z M 56.8 6.5 L 53.0 12.6 L 57.5 12.6 L 56.8 6.5 Z"
          fill={skin.primaryText}
          fillRule="evenodd"
        />
      </Svg>
    );
  }
  if (scheme === 'gpn') {
    return (
      <View style={styles.schemeGpnPill}>
        <Svg width={11} height={10} viewBox="0 0 16 14" fill="none">
          <Path d="M1 3L8 1L7 5.5L2 7L1 3Z" fill="#DC2626" />
          <Path d="M8 1L15 3L14 7L9 5.5L8 1Z" fill="#1D4ED8" />
          <Path d="M3 8.5L8 6.5L13 8.5L8 13L3 8.5Z" fill="#1E3A8A" />
        </Svg>
        <Text style={styles.schemePillText}>GPN</Text>
      </View>
    );
  }
  if (scheme === 'flazz' || scheme === 'tapcash' || scheme === 'brizzi' || scheme === 'emoney') {
    return renderContactlessWave(skin.primaryText, 15);
  }
  return null;
}

export const WalletCardVisual = React.memo<WalletCardVisualProps>(({
  wallet,
  width,
  privacyMode,
  skinOverride,
  style,
}) => {
  const cardWidth = Math.max(160, width);
  const cardHeight = Math.round(cardWidth * CARD_ASPECT_RATIO);
  const skin = skinOverride || resolveCardSkin(wallet);
  const imageAsset = CARD_SKIN_ASSETS[skin.id];

  const displayName = wallet.name?.trim() || (wallet.type ? `${wallet.type} Account` : 'Account');
  const portraitNumber = privacyMode
    ? '•••• ••••'
    : maskAccountPrefix(wallet.accountNumber);

  const isLeather = skin.finish === 'leather';
  const primaryTextColor = imageAsset ? '#FFFFFF' : skin.primaryText;
  const secondaryTextColor = imageAsset ? 'rgba(255,255,255,0.82)' : skin.secondaryText;
  const leatherFlapH = Math.round(cardHeight * 0.38);
  const leatherClaspY = Math.round(cardHeight * 0.58);

  const svgInstanceId = useId();
  const safeSvgId = `skin_${skin.id}_${svgInstanceId}`.replace(/[^a-zA-Z0-9_]/g, '_');

  return (
    <View
      style={[
        styles.cardShell,
        {
          width: cardWidth,
          height: cardHeight,
          borderColor: skin.borderColor,
        },
        style,
      ]}
    >
      {/* Layer 1: Authentic REKA Upright Portrait Background */}
      {imageAsset ? (
        <>
          <Image
            source={imageAsset}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
          <Svg
            width={cardWidth}
            height={Math.round(cardHeight * 0.44)}
            style={styles.topScrim}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id={`${safeSvgId}_pscrim`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0.62" />
                <Stop offset="0.65" stopColor="#000000" stopOpacity="0.30" />
                <Stop offset="1" stopColor="#000000" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect
              x={0}
              y={0}
              width={cardWidth}
              height={Math.round(cardHeight * 0.44)}
              fill={`url(#${safeSvgId}_pscrim)`}
            />
          </Svg>
        </>
      ) : isLeather ? (
        <Svg
          width={cardWidth}
          height={cardHeight}
          viewBox={`0 0 ${cardWidth} ${cardHeight}`}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id={`${safeSvgId}_pbg`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={skin.gradient[0]} />
              <Stop offset="0.55" stopColor={skin.gradient[1]} />
              <Stop offset="1" stopColor={skin.gradient[2]} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={cardWidth} height={cardHeight} fill={`url(#${safeSvgId}_pbg)`} />
          <Rect x={0} y={0} width={cardWidth} height={leatherFlapH} fill="#000000" fillOpacity={0.14} />
          <Line
            x1={0}
            y1={leatherFlapH}
            x2={cardWidth}
            y2={leatherFlapH}
            stroke="#1A0E0A"
            strokeWidth={1.5}
            strokeOpacity={0.6}
          />
          <Rect
            x={8}
            y={8}
            width={cardWidth - 16}
            height={cardHeight - 16}
            rx={11}
            fill="none"
            stroke={skin.accentColor}
            strokeOpacity={0.5}
            strokeWidth={1.25}
            strokeDasharray="5,4"
          />
          <Rect
            x={cardWidth - 36}
            y={leatherClaspY}
            width={38}
            height={26}
            rx={13}
            fill="#3E251B"
            stroke={skin.accentColor}
            strokeOpacity={0.4}
            strokeWidth={1}
          />
          <Circle
            cx={cardWidth - 21}
            cy={leatherClaspY + 13}
            r={5.5}
            fill={skin.accentSecondary || '#D4AF37'}
          />
          <Circle
            cx={cardWidth - 22.5}
            cy={leatherClaspY + 11.5}
            r={2}
            fill="#FEF3C7"
            fillOpacity={0.75}
          />
        </Svg>
      ) : (
        <CardBrandArtwork
          skin={skin}
          width={cardWidth}
          height={cardHeight}
          svgId={safeSvgId}
          portrait
        />
      )}

      {/* Layer 2: Upright Portrait Content Layout */}
      <View style={styles.portraitInner}>
        <View>
          <Text
            style={[styles.portraitName, { color: primaryTextColor }]}
            numberOfLines={2}
          >
            {displayName}
          </Text>

          {portraitNumber ? (
            <View style={styles.portraitNumRow}>
              <CreditCard size={11} color={secondaryTextColor} />
              <Text
                style={[styles.portraitNumText, { color: secondaryTextColor }]}
                numberOfLines={1}
              >
                {portraitNumber}
              </Text>
            </View>
          ) : null}

          <Text
            style={[styles.portraitBalance, { color: primaryTextColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatCurrency(wallet.balance, wallet.currency, privacyMode)}
          </Text>
        </View>

        <View style={styles.portraitBottomRow}>
          <View style={styles.portraitBrandSlot}>
            {!imageAsset ? <CardBrandLogo skin={skin} variant="portrait" /> : null}
          </View>

          {!imageAsset ? renderSchemeEmblem(skin.scheme, skin) : null}
        </View>
      </View>
    </View>
  );
});

WalletCardVisual.displayName = 'WalletCardVisual';

const styles = StyleSheet.create({
  cardShell: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  schemeGpnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.10)',
  },
  schemePillText: {
    fontFamily: FontFamily.sans,
    fontSize: 8.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  portraitInner: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 15,
    paddingBottom: 14,
    justifyContent: 'space-between',
  },
  portraitName: {
    ...Typography.subheading,
    fontSize: 13.5,
    lineHeight: 17,
    fontWeight: '700',
    includeFontPadding: false,
  },
  portraitNumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 5,
  },
  portraitNumText: {
    ...Typography.mono,
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 0.3,
    includeFontPadding: false,
  },
  portraitBalance: {
    ...Typography.mono,
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.25,
    marginTop: 7,
    includeFontPadding: false,
  },
  portraitBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 20,
  },
  portraitBrandSlot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
  },
});
