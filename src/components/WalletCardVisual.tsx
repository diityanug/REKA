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
import { Banknote } from 'lucide-react-native';
import { FontFamily, Typography } from '../theme/tokens';
import { Wallet } from '../types';
import { resolveCardSkin, CardSkinConfig, CardScheme } from '../constants/cardSkins';
import { CARD_SKIN_ASSETS } from '../constants/cardSkinAssets';
import { formatCurrency } from '../utils/formatters';

export const CARD_ASPECT_RATIO = 1.586; // ISO/IEC 7810 ID-1 standard
export const CARD_PEEK_HEIGHT = 66;

interface WalletCardVisualProps {
  wallet: Pick<Wallet, 'id' | 'name' | 'type' | 'balance' | 'currency' | 'color' | 'accountNumber' | 'cardSkin'>;
  width: number;
  privacyMode: boolean;
  skinOverride?: CardSkinConfig;
  compactPreview?: boolean;
  style?: StyleProp<ViewStyle>;
}

function renderSchemeEmblem(scheme: CardScheme, skin: CardSkinConfig) {
  if (scheme === 'mastercard') {
    return (
      <Svg width={36} height={22} viewBox="0 0 36 22">
        <Circle cx={13} cy={11} r={9} fill="#EB001B" fillOpacity={0.92} />
        <Circle cx={23} cy={11} r={9} fill="#F79E1B" fillOpacity={0.92} />
      </Svg>
    );
  }
  if (scheme === 'visa') {
    return (
      <Text style={[styles.schemeVisaText, { color: skin.primaryText }]}>VISA</Text>
    );
  }
  if (scheme === 'gpn') {
    return (
      <View style={styles.schemeGpnPill}>
        <View style={styles.schemeGpnDotRed} />
        <Text style={styles.schemePillTextDark}>GPN</Text>
      </View>
    );
  }
  if (scheme === 'flazz') {
    return (
      <View style={styles.schemePill}>
        <Text style={styles.schemePillTextDark}>Flazz Gen 2</Text>
      </View>
    );
  }
  if (scheme === 'tapcash') {
    return (
      <View style={styles.schemePill}>
        <Text style={styles.schemePillTextDark}>TapCash</Text>
      </View>
    );
  }
  if (scheme === 'brizzi') {
    return (
      <View style={styles.schemePill}>
        <Text style={styles.schemePillTextDark}>BRIZZI</Text>
      </View>
    );
  }
  if (scheme === 'emoney') {
    return (
      <View style={[styles.schemeOutlinePill, { borderColor: skin.secondaryText }]}>
        <Text style={[styles.schemeOutlineText, { color: skin.primaryText }]}>e-money</Text>
      </View>
    );
  }
  if (scheme === 'emas') {
    return (
      <View style={[styles.schemeGoldBadge, { backgroundColor: skin.accentColor }]}>
        <Text style={styles.schemeGoldText}>TABUNGAN EMAS</Text>
      </View>
    );
  }
  if (scheme === 'cash') {
    return (
      <View style={styles.cashCornerBadge}>
        <Banknote size={14} color={skin.accentColor} />
      </View>
    );
  }
  if (scheme === 'ewallet') {
    return (
      <View style={[styles.schemeOutlinePill, { borderColor: skin.secondaryText }]}>
        <Text style={[styles.schemeOutlineText, { color: skin.primaryText }]}>PASS</Text>
      </View>
    );
  }
  return null;
}

function renderEmvChip(isLightCard: boolean) {
  const metalFill = isLightCard ? '#C9A23F' : '#E2C675';
  const stroke = isLightCard ? '#7A5B14' : '#8A6F28';
  return (
    <Svg width={36} height={26} viewBox="0 0 36 26">
      <Rect x={0.5} y={0.5} width={35} height={25} rx={5} fill={metalFill} stroke={stroke} strokeWidth={0.8} />
      <Line x1={12} y1={1} x2={12} y2={25} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
      <Line x1={24} y1={1} x2={24} y2={25} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
      <Line x1={1} y1={9} x2={12} y2={9} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
      <Line x1={1} y1={17} x2={12} y2={17} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
      <Line x1={24} y1={9} x2={35} y2={9} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
      <Line x1={24} y1={17} x2={35} y2={17} stroke={stroke} strokeWidth={0.7} strokeOpacity={0.65} />
    </Svg>
  );
}

function renderContactlessWave(color: string) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path d="M8.5 16.5C10.2 14.2 10.2 9.8 8.5 7.5" stroke={color} strokeWidth={2} strokeLinecap="round" strokeOpacity={0.85} />
      <Path d="M12.2 18.8C14.7 15.1 14.7 8.9 12.2 5.2" stroke={color} strokeWidth={2} strokeLinecap="round" strokeOpacity={0.85} />
      <Path d="M15.9 21C19.2 16 19.2 8 15.9 3" stroke={color} strokeWidth={2} strokeLinecap="round" strokeOpacity={0.85} />
    </Svg>
  );
}

export const WalletCardVisual = React.memo<WalletCardVisualProps>(({
  wallet,
  width,
  privacyMode,
  skinOverride,
  compactPreview = false,
  style,
}) => {
  const cardWidth = Math.max(200, width);
  const cardHeight = Math.round(cardWidth / CARD_ASPECT_RATIO);
  const skin = skinOverride || resolveCardSkin(wallet);
  const imageAsset = CARD_SKIN_ASSETS[skin.id];

  const displayName = wallet.name?.trim() || (wallet.type ? `${wallet.type} Account` : 'Account');
  const rawAccNum = (wallet.accountNumber || '').trim();
  const hasCustomNumber = Boolean(rawAccNum && rawAccNum.toLowerCase() !== 'main');
  const maskedNumber = privacyMode
    ? '••••  ••••'
    : hasCustomNumber
      ? rawAccNum
      : skin.minimalFront
        ? ''
        : skin.issuerTag;

  const isLeather = skin.finish === 'leather';
  // Minimal digital-front cards (e.g. Jago Digital Yellow, e-wallets, transit, cash) omit EMV chips;
  // physical numberless debit cards like bluDebit still retain their physical chip.
  const showCardChip =
    !imageAsset &&
    !isLeather &&
    skin.finish !== 'pass' &&
    skin.finish !== 'transit' &&
    skin.scheme !== 'flazz' &&
    skin.scheme !== 'tapcash' &&
    skin.scheme !== 'brizzi' &&
    skin.scheme !== 'emoney' &&
    (!skin.minimalFront || skin.id === 'blu_debit');

  const showContactless =
    !imageAsset &&
    !isLeather &&
    skin.finish !== 'pass' &&
    skin.scheme !== 'emas';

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
      {/* Layer 1: Official 1:1 Image Asset OR Procedural Surface */}
      {imageAsset ? (
        <>
          <Image
            source={imageAsset}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
          {/* Top-58pt Contrast Scrim so Peek Header is always legible */}
          <Svg
            width={cardWidth}
            height={88}
            style={styles.topScrim}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id={`${safeSvgId}_scrim`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0.62" />
                <Stop offset="0.65" stopColor="#000000" stopOpacity="0.32" />
                <Stop offset="1" stopColor="#000000" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={cardWidth} height={88} fill={`url(#${safeSvgId}_scrim)`} />
          </Svg>
        </>
      ) : (
        <Svg
          width={cardWidth}
          height={cardHeight}
          viewBox={`0 0 ${cardWidth} ${cardHeight}`}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id={`${safeSvgId}_bg`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={skin.gradient[0]} />
              <Stop offset="0.55" stopColor={skin.gradient[1]} />
              <Stop offset="1" stopColor={skin.gradient[2]} />
            </LinearGradient>
            <LinearGradient id={`${safeSvgId}_sheen`} x1="0" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={skin.isDarkBackground ? '0.08' : '0.18'} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.02" />
              <Stop offset="1" stopColor="#000000" stopOpacity={skin.isDarkBackground ? '0.14' : '0'} />
            </LinearGradient>
          </Defs>

          <Rect x={0} y={0} width={cardWidth} height={cardHeight} fill={`url(#${safeSvgId}_bg)`} />

          {isLeather ? (
            <>
              {/* Stitched Leather Wallet Surface (aligned with peek header boundary) */}
              <Rect
                x={0}
                y={0}
                width={cardWidth}
                height={compactPreview ? 48 : CARD_PEEK_HEIGHT}
                fill="#000000"
                fillOpacity={0.14}
              />
              <Line
                x1={0}
                y1={compactPreview ? 48 : CARD_PEEK_HEIGHT}
                x2={cardWidth}
                y2={compactPreview ? 48 : CARD_PEEK_HEIGHT}
                stroke="#1A0E0A"
                strokeWidth={1.5}
                strokeOpacity={0.6}
              />
              {/* Saddle-stitch inner border */}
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
              {/* Right-side leather clasp tab + brass snap */}
              <Rect
                x={cardWidth - 36}
                y={Math.round(cardHeight * 0.56)}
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
                cy={Math.round(cardHeight * 0.56) + 13}
                r={5.5}
                fill={skin.accentSecondary || '#D4AF37'}
              />
              <Circle
                cx={cardWidth - 22.5}
                cy={Math.round(cardHeight * 0.56) + 11.5}
                r={2}
                fill="#FEF3C7"
                fillOpacity={0.75}
              />
            </>
          ) : (
            <>
              {/* Authentic geometric swoosh / foil sheen */}
              <Path
                d={`M ${cardWidth * 0.42} 0 C ${cardWidth * 0.58} ${cardHeight * 0.48}, ${cardWidth * 0.25} ${cardHeight * 0.72}, ${cardWidth * 0.14} ${cardHeight} L ${cardWidth} ${cardHeight} L ${cardWidth} 0 Z`}
                fill={skin.accentColor}
                fillOpacity={skin.id === 'jago_visa_yellow' ? 0.16 : 0.14}
              />
              {skin.accentSecondary ? (
                <Circle
                  cx={cardWidth * 0.88}
                  cy={cardHeight * 0.86}
                  r={cardHeight * 0.48}
                  fill={skin.accentSecondary}
                  fillOpacity={0.18}
                />
              ) : null}
              <Rect x={0} y={0} width={cardWidth} height={cardHeight} fill={`url(#${safeSvgId}_sheen)`} />
            </>
          )}
        </Svg>
      )}

      {/* Layer 2: Apple Wallet Top 58pt Peek Header (Visible Even When Stacked) */}
      <View
        style={[
          styles.peekHeader,
          compactPreview && styles.peekHeaderCompact,
        ]}
      >
        <View style={styles.peekLeft}>
          <Text
            style={[
              styles.peekName,
              { color: imageAsset ? '#FFFFFF' : skin.primaryText },
              compactPreview && { fontSize: 13.5 },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
          >
            {displayName}
          </Text>
          <Text
            style={[
              styles.peekTag,
              { color: imageAsset ? 'rgba(255,255,255,0.82)' : skin.secondaryText },
              compactPreview && { fontSize: 10, lineHeight: 13 },
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {isLeather ? 'Cash Wallet' : `${skin.brandWordmark} · ${wallet.type}`}
          </Text>
        </View>

        <View style={styles.peekRight}>
          <Text
            style={[
              styles.peekBalance,
              { color: imageAsset ? '#FFFFFF' : skin.primaryText },
              compactPreview && { fontSize: 13.5 },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {formatCurrency(wallet.balance, wallet.currency, privacyMode)}
          </Text>
        </View>
      </View>

      {/* Layer 3: Lower Card Body (Revealed on front card or when pulled to focus) */}
      <View style={[styles.lowerBody, compactPreview && styles.lowerBodyCompact]}>
        <View style={styles.hardwareRow}>
          {showCardChip ? renderEmvChip(!skin.isDarkBackground) : <View />}
          {showContactless ? (
            <View style={{ marginLeft: showCardChip ? 10 : 0 }}>
              {renderContactlessWave(skin.primaryText)}
            </View>
          ) : null}
        </View>

        <View style={styles.bottomFooterRow}>
          <View style={styles.bottomLeft}>
            <Text
              style={[
                styles.cardNumberText,
                { color: imageAsset ? 'rgba(255,255,255,0.9)' : skin.secondaryText },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {maskedNumber}
            </Text>
            <View
              style={[
                styles.currencyChip,
                {
                  backgroundColor: skin.isDarkBackground || imageAsset
                    ? 'rgba(255,255,255,0.16)'
                    : 'rgba(0,0,0,0.08)',
                },
              ]}
            >
              <Text
                style={[
                  styles.currencyChipText,
                  { color: imageAsset ? '#FFFFFF' : skin.primaryText },
                ]}
              >
                {wallet.currency}
              </Text>
            </View>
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
  peekHeader: {
    height: CARD_PEEK_HEIGHT,
    paddingHorizontal: 18,
    paddingTop: 9,
    paddingBottom: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  peekHeaderCompact: {
    height: 48,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 6,
  },
  peekLeft: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  peekName: {
    ...Typography.subheading,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    includeFontPadding: false,
  },
  peekTag: {
    ...Typography.caption,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    marginTop: 1,
    includeFontPadding: false,
  },
  peekRight: {
    maxWidth: '46%',
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
  },
  peekBalance: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
    includeFontPadding: false,
  },
  lowerBody: {
    flex: 1,
    paddingHorizontal: 18,
    paddingBottom: 16,
    paddingTop: 10,
    justifyContent: 'space-between',
  },
  lowerBodyCompact: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    paddingTop: 6,
  },
  hardwareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 28,
  },
  bottomFooterRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  bottomLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardNumberText: {
    ...Typography.code,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  currencyChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
  },
  currencyChipText: {
    ...Typography.code,
    fontSize: 9.5,
    fontWeight: '700',
    includeFontPadding: false,
  },
  schemeVisaText: {
    fontFamily: FontFamily.sans,
    fontSize: 18,
    fontStyle: 'italic',
    letterSpacing: 0.5,
    fontWeight: '800',
  },
  schemePill: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  schemeGpnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.10)',
  },
  schemeGpnDotRed: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#DC2626',
  },
  schemePillTextDark: {
    fontFamily: FontFamily.sans,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  schemeOutlinePill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  schemeOutlineText: {
    fontFamily: FontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  schemeGoldBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  schemeGoldText: {
    fontFamily: FontFamily.sans,
    fontSize: 9,
    fontWeight: '800',
    color: '#1F1605',
    letterSpacing: 0.6,
  },
  cashCornerBadge: {
    width: 28,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
