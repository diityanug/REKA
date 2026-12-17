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
import { CardBrandArtwork } from './CardBrandArtwork';
import { formatCurrency } from '../utils/formatters';

export const CARD_ASPECT_RATIO = 1.586; // ISO/IEC 7810 ID-1 standard
export const CARD_PEEK_HEIGHT = 66;
const JAGO_LOGO_ASSET = require('../../assets/cards/logo_jago.png');
const BLU_LOGO_ASSET = require('../../assets/cards/logo_blu.png');

interface WalletCardVisualProps {
  wallet: Pick<Wallet, 'id' | 'name' | 'type' | 'balance' | 'currency' | 'color' | 'accountNumber' | 'cardSkin'>;
  width: number;
  privacyMode: boolean;
  skinOverride?: CardSkinConfig;
  compactPreview?: boolean;
  style?: StyleProp<ViewStyle>;
}

function renderSchemeEmblem(
  scheme: CardScheme,
  skin: CardSkinConfig,
  compactPreview = false
) {
  if (scheme === 'mastercard') {
    return (
      <Svg
        width={compactPreview ? 36 : 52}
        height={compactPreview ? 22 : 32}
        viewBox="0 0 52 32"
      >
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
      <Svg width={56} height={18} viewBox="0 0 64 21" fill="none">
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
        <Svg width={13} height={12} viewBox="0 0 16 14" fill="none">
          <Path d="M1 3L8 1L7 5.5L2 7L1 3Z" fill="#DC2626" />
          <Path d="M8 1L15 3L14 7L9 5.5L8 1Z" fill="#1D4ED8" />
          <Path d="M3 8.5L8 6.5L13 8.5L8 13L3 8.5Z" fill="#1E3A8A" />
        </Svg>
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
    return null;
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
        <Text style={styles.schemeGoldText}>
          {skin.id === 'pegadaian_emas' ? 'GOLD SAVINGS' : 'INVESTMENT'}
        </Text>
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

function renderEmvChip(tone: 'silver' | 'gold-dark' | 'gold-light') {
  const metalFill =
    tone === 'silver' ? '#D6DCE5' : tone === 'gold-dark' ? '#C9A23F' : '#E2C675';
  const stroke =
    tone === 'silver' ? '#7B8798' : tone === 'gold-dark' ? '#7A5B14' : '#8A6F28';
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
      : '';
  const headerSubtitle = hasCustomNumber ? maskedNumber : '';

  const isLeather = skin.finish === 'leather';
  const chipTone: 'silver' | 'gold-dark' | 'gold-light' =
    skin.id === 'blu_debit' ||
    skin.id === 'bni_bank' ||
    skin.id === 'bca_paspor_platinum'
      ? 'silver'
      : !skin.isDarkBackground
        ? 'gold-dark'
        : 'gold-light';

  // Virtual passes/transit/cash omit EMV chips; physical debit cards keep theirs even when minimal-front.
  const showCardChip =
    !imageAsset &&
    !isLeather &&
    skin.finish !== 'pass' &&
    skin.finish !== 'transit' &&
    skin.scheme !== 'flazz' &&
    skin.scheme !== 'tapcash' &&
    skin.scheme !== 'brizzi' &&
    skin.scheme !== 'emoney' &&
    (!skin.minimalFront ||
      skin.id === 'blu_debit' ||
      skin.id === 'seabank_id' ||
      skin.id === 'jago_visa_yellow');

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
      {/* Layer 1: Official Image Asset OR Stitched Leather OR Bespoke Brand Artwork */}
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
      ) : isLeather ? (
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
          </Defs>

          <Rect x={0} y={0} width={cardWidth} height={cardHeight} fill={`url(#${safeSvgId}_bg)`} />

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
        </Svg>
      ) : (
        <CardBrandArtwork
          skin={skin}
          width={cardWidth}
          height={cardHeight}
          svgId={safeSvgId}
        />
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
          {headerSubtitle ? (
            <Text
              style={[
                styles.peekTag,
                { color: imageAsset ? 'rgba(255,255,255,0.82)' : skin.secondaryText },
                compactPreview && { fontSize: 10, lineHeight: 13 },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {headerSubtitle}
            </Text>
          ) : null}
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
          {showCardChip ? renderEmvChip(chipTone) : <View />}
          {showContactless ? (
            <View style={{ marginLeft: showCardChip ? 10 : 0 }}>
              {renderContactlessWave(skin.primaryText)}
            </View>
          ) : null}
        </View>

        <View style={styles.bottomFooterRow}>
          <View style={styles.bottomLeft}>
            {!imageAsset &&
            (skin.id === 'jago_visa_yellow' || skin.id === 'jago_visa_purple') ? (
              <Image
                source={JAGO_LOGO_ASSET}
                style={[
                  styles.jagoLogo,
                  compactPreview && styles.jagoLogoCompact,
                  {
                    tintColor:
                      skin.id === 'jago_visa_yellow' ? '#141002' : '#FACC15',
                  },
                ]}
                resizeMode="contain"
              />
            ) : !imageAsset && skin.id === 'blu_debit' ? (
              <Image
                source={BLU_LOGO_ASSET}
                style={[
                  styles.bluLogo,
                  compactPreview && styles.bluLogoCompact,
                ]}
                resizeMode="contain"
              />
            ) : null}
          </View>

          {!imageAsset ? renderSchemeEmblem(skin.scheme, skin, compactPreview) : null}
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
  jagoLogo: {
    width: 88,
    height: 38,
    marginBottom: -3,
  },
  jagoLogoCompact: {
    width: 60,
    height: 26,
    marginBottom: -2,
  },
  bluLogo: {
    width: 54,
    height: 24,
  },
  bluLogoCompact: {
    width: 38,
    height: 17,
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
