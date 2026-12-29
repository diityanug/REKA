import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import {
  Banknote,
  Building2,
  CreditCard,
  Smartphone,
  TrendingUp,
} from 'lucide-react-native';
import { CardSkinConfig } from '../constants/cardSkins';
import { FontFamily } from '../theme/tokens';
import { ContactlessCardIcon } from './icons/ContactlessCardIcon';

const JAGO_LOGO_ASSET = require('../../assets/cards/logo_jago.png');
const BLU_LOGO_ASSET = require('../../assets/cards/logo_blu.png');
const BCA_LOGO_ASSET = require('../../assets/cards/logo_bca.png');
const SEABANK_LOGO_ASSET = require('../../assets/cards/logo_seabank.png');
const BNI_LOGO_ASSET = require('../../assets/cards/logo_bni.png');
const SHOPEEPAY_LOGO_ASSET = require('../../assets/cards/logo_shopeepay.png');
const GOPAY_LOGO_ASSET = require('../../assets/cards/logo_gopay.png');
const TAPCASH_LOGO_ASSET = require('../../assets/cards/logo_tapcash.png');

export type CardBrandLogoVariant = 'portrait' | 'landscape' | 'compact';

interface CardBrandLogoProps {
  skin: CardSkinConfig;
  variant?: CardBrandLogoVariant;
}

export const CardBrandLogo = React.memo<CardBrandLogoProps>(({
  skin,
  variant = 'portrait',
}) => {
  const isPortrait = variant === 'portrait';
  const isCompact = variant === 'compact';
  const iconSz = isPortrait ? 15 : isCompact ? 15 : 19;
  const textSz = isPortrait ? 12.5 : isCompact ? 12.5 : 15.5;
  const textLine = isPortrait ? 15 : isCompact ? 15 : 19;
  const fg = skin.primaryText;

  const textStyle = [
    styles.wordmark,
    {
      fontSize: textSz,
      lineHeight: textLine,
      color: fg,
    },
  ];

  switch (skin.id) {
    /* ── Official PNG Brand Marks ─────────────────────────────────────────── */
    case 'jago_visa_yellow':
    case 'jago_visa_purple':
      return (
        <Image
          source={JAGO_LOGO_ASSET}
          style={[
            isPortrait
              ? styles.jagoPortrait
              : isCompact
                ? styles.jagoCompact
                : styles.jagoLandscape,
            {
              tintColor:
                skin.id === 'jago_visa_yellow' ? '#141002' : '#FACC15',
            },
          ]}
          resizeMode="contain"
        />
      );

    case 'blu_debit':
      return (
        <Image
          source={BLU_LOGO_ASSET}
          style={
            isPortrait
              ? styles.bluPortrait
              : isCompact
                ? styles.bluCompact
                : styles.bluLandscape
          }
          resizeMode="contain"
        />
      );

    /* ── Authentic Traced Vector Marks ────────────────────────────────────── */
    case 'krom_visa':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22">
            <Rect x={0} y={0} width={22} height={22} rx={4.5} fill="#FFFFFF" />
            <Path
              d="M 9.2 4.2 L 12.1 4.2 L 10.6 10.3 C 12.3 9.2, 14.0 7.9, 15.2 6.0 L 17.6 7.3 C 16.0 9.4, 14.6 10.7, 13.2 11.6 C 15.7 12.8, 16.4 15.4, 15.4 18.0 L 12.6 18.0 C 13.5 15.5, 12.9 13.3, 9.5 12.5 L 7.4 17.8 L 4.9 16.3 L 9.2 4.2 Z"
              fill="#5B12DA"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.35, color: '#FFFFFF' }]} numberOfLines={1}>
            krom
          </Text>
        </View>
      );

    case 'bni_tapcash':
      return (
        <Image
          source={TAPCASH_LOGO_ASSET}
          style={
            isPortrait
              ? styles.tapcashPortrait
              : isCompact
                ? styles.tapcashCompact
                : styles.tapcashLandscape
          }
          resizeMode="contain"
        />
      );

    case 'mandiri_emoney':
      return (
        <View style={styles.mandiriEmoneyWrap}>
          {/* Authentic Mandiri golden wave ribbon above crisp lowercase e-money */}
          <Svg width={isPortrait ? 52 : 64} height={isPortrait ? 8 : 10} viewBox="0 0 64 10" fill="none">
            <Path
              d="M 2 7.5 C 16 1, 32 9.5, 48 3.5 C 54 1.5, 59 2.2, 62 1.2 L 62 4.2 C 58 5.2, 53 4.8, 47 6.8 C 31 12.2, 15 4.2, 2 9.5 Z"
              fill="#FFB81C"
            />
          </Svg>
          <View style={styles.rowTight}>
            <Text style={[textStyle, { fontStyle: 'italic', letterSpacing: -0.4, color: '#FFFFFF' }]} numberOfLines={1}>
              e-money
            </Text>
          </View>
        </View>
      );

    case 'bca_flazz_gen2':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            {/* Dynamic Flazz speed-shard emblem */}
            <Polygon points="2,17 11,3 17,3 8,17" fill="#38BDF8" />
            <Polygon points="10,17 17,6 22,6 15,17" fill="#FACC15" />
            <Polygon points="6,11 16,11 14.5,14 4.5,14" fill="#FFFFFF" />
          </Svg>
          <Text style={[textStyle, { fontStyle: 'italic', letterSpacing: -0.35, color: '#FFFFFF' }]} numberOfLines={1}>
            Flazz
          </Text>
        </View>
      );

    case 'bri_brizzi':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={0} y={0} width={22} height={22} rx={5} fill="#FFFFFF" />
            <Path d="M 4 14.5 C 7 8, 12 6, 18 6.5" stroke="#00529C" strokeWidth={2.5} strokeLinecap="round" />
            <Path d="M 5 17 C 9 11.5, 13.5 10, 18.5 10.5" stroke="#F58220" strokeWidth={2.4} strokeLinecap="round" />
          </Svg>
          <Text style={[textStyle, { fontStyle: 'italic', letterSpacing: 0.2, color: '#FFFFFF' }]} numberOfLines={1}>
            BRIZZI
          </Text>
        </View>
      );

    case 'dki_jakcard':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={11} cy={3.8} r={2} fill="#FBBF24" />
            <Polygon points="9.6,6 12.4,6 13.4,15.5 8.6,15.5" fill="#FFFFFF" />
            <Polygon points="6.5,15.5 15.5,15.5 17,19 5,19" fill="#EF4444" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            JakCard
          </Text>
        </View>
      );

    case 'jaklingko_card':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            <Circle cx={8.5} cy={10} r={5.5} stroke="#0EA5E9" strokeWidth={2.5} />
            <Circle cx={15.5} cy={10} r={5.5} stroke="#F97316" strokeWidth={2.5} />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            JakLingko
          </Text>
        </View>
      );

    case 'kmt_commuter':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            <Polygon points="2,3 9,3 14,10 9,17 2,17 7,10" fill="#DC2626" />
            <Polygon points="11,3 17,3 22,10 17,17 11,17 16,10" fill="#F59E0B" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.5 }]} numberOfLines={1}>
            KMT
          </Text>
        </View>
      );

    /* ── Major Indonesian Banks ───────────────────────────────────────────── */
    case 'bca_paspor_blue':
    case 'bca_paspor_gold':
    case 'bca_paspor_platinum':
      return (
        <Image
          source={BCA_LOGO_ASSET}
          style={[
            isPortrait
              ? styles.bcaPortrait
              : isCompact
                ? styles.bcaCompact
                : styles.bcaLandscape,
            { tintColor: fg },
          ]}
          resizeMode="contain"
        />
      );

    case 'mandiri_bank':
      return (
        <View style={styles.mandiriEmoneyWrap}>
          <Svg width={isPortrait ? 52 : 64} height={isPortrait ? 7 : 9} viewBox="0 0 64 10" fill="none">
            <Path
              d="M 2 7.5 C 16 1, 32 9.5, 48 3.5 C 54 1.5, 59 2.2, 62 1.2 L 62 4.2 C 58 5.2, 53 4.8, 47 6.8 C 31 12.2, 15 4.2, 2 9.5 Z"
              fill="#FFB81C"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.35, color: '#FFFFFF' }]} numberOfLines={1}>
            mandiri
          </Text>
        </View>
      );

    case 'bni_bank':
      return (
        <Image
          source={BNI_LOGO_ASSET}
          style={
            isPortrait
              ? styles.bniPortrait
              : isCompact
                ? styles.bniCompact
                : styles.bniLandscape
          }
          resizeMode="contain"
        />
      );

    case 'bri_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={0} y={0} width={22} height={22} rx={4.5} fill="#FFFFFF" />
            <Path
              d="M 5.5 5.5 H 12.2 C 14.3 5.5, 15.6 6.7, 15.6 8.3 C 15.6 9.5, 14.8 10.4, 13.7 10.7 C 15.1 11.1, 16.1 12.2, 16.1 13.7 C 16.1 15.6, 14.6 16.8, 12.3 16.8 H 5.5 Z M 8.5 7.9 V 9.8 H 11.7 C 12.4 9.8, 12.8 9.4, 12.8 8.85 C 12.8 8.25, 12.4 7.9, 11.7 7.9 Z M 8.5 12 V 14.3 H 12 C 12.8 14.3, 13.2 13.9, 13.2 13.15 C 13.2 12.4, 12.8 12, 12 12 Z"
              fill="#00529C"
              fillRule="evenodd"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.5, color: '#FFFFFF' }]} numberOfLines={1}>
            BRI
          </Text>
        </View>
      );

    case 'bsi_bank':
      return (
        <View style={styles.row}>
          <Text style={[textStyle, { letterSpacing: 0.4, color: '#FFFFFF' }]} numberOfLines={1}>
            BSI
          </Text>
          <Svg width={iconSz - 1} height={iconSz - 1} viewBox="0 0 20 20" fill="none" style={{ marginLeft: -2, marginTop: -3 }}>
            <Polygon
              points="10,1.5 12.4,7.2 18.5,7.6 13.8,11.6 15.3,17.6 10,14.3 4.7,17.6 6.2,11.6 1.5,7.6 7.6,7.2"
              fill="#F59E0B"
            />
          </Svg>
        </View>
      );

    case 'seabank_id':
      return (
        <Image
          source={SEABANK_LOGO_ASSET}
          style={
            isPortrait
              ? styles.seabankPortrait
              : isCompact
                ? styles.seabankCompact
                : styles.seabankLandscape
          }
          resizeMode="contain"
        />
      );

    case 'neobank_bnc':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={1} y={1} width={20} height={20} rx={6} fill="#18181B" />
            <Circle cx={11} cy={11} r={5} fill="#FACC15" />
            <Circle cx={14.5} cy={7.5} r={2.2} fill="#EA580C" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.35 }]} numberOfLines={1}>
            neobank
          </Text>
        </View>
      );

    case 'jenius_smbc':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={9} cy={11} r={6.5} fill="#0284C7" />
            <Circle cx={15.5} cy={7} r={3.5} fill="#F97316" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.3 }]} numberOfLines={1}>
            Jenius
          </Text>
        </View>
      );

    case 'superbank_id':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={1} y={1} width={20} height={20} rx={6} fill="#84CC16" />
            <Path d="M 12.5 4.5 L 7 12 H 11.5 L 9.5 17.5 L 15 10 H 10.5 Z" fill="#043D2E" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.3 }]} numberOfLines={1}>
            superbank
          </Text>
        </View>
      );

    case 'bank_saqu':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={1} y={1} width={20} height={20} rx={6} fill="#059669" />
            <Path d="M 6.5 11.5 C 6.5 8.5, 15.5 8.5, 15.5 11.5 C 15.5 14.8, 6.5 14.8, 6.5 11.5 Z" fill="#FFFFFF" />
            <Circle cx={15} cy={6.8} r={2} fill="#38BDF8" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            Bank Saqu
          </Text>
        </View>
      );

    case 'allo_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={11} cy={11} r={7.5} stroke="#FB7185" strokeWidth={3} />
            <Circle cx={11} cy={11} r={2.8} fill="#FFFFFF" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.3 }]} numberOfLines={1}>
            allo bank
          </Text>
        </View>
      );

    case 'hibank_id':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={1} y={1} width={20} height={20} rx={6} fill="#06B6D4" />
            <Path d="M 6.5 6 V 16 M 6.5 11 H 12.5 V 16 M 15.5 10 V 16" stroke="#0F172A" strokeWidth={2.2} strokeLinecap="round" />
            <Circle cx={15.5} cy={6.8} r={1.3} fill="#0F172A" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            hibank
          </Text>
        </View>
      );

    case 'line_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Path
              d="M 11 2.5 C 5.8 2.5, 2 5.9, 2 10.2 C 2 13.8, 4.9 16.7, 9 17.6 L 8.5 20 L 12.4 17.8 C 17 17.3, 20 14.1, 20 10.2 C 20 5.9, 16.2 2.5, 11 2.5 Z"
              fill="#34D399"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            LINE Bank
          </Text>
        </View>
      );

    case 'aladin_syariah':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Path d="M 14.5 4.5 A 7.2 7.2 0 1 0 16.5 16 A 5.6 5.6 0 1 1 14.5 4.5 Z" fill="#7DD3FC" />
            <Circle cx={15.5} cy={8} r={2} fill="#FFFFFF" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            aladin
          </Text>
        </View>
      );

    case 'cimb_niaga':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Polygon points="7,2 15,2 20,7 20,15 15,20 7,20 2,15 2,7" fill="#FFFFFF" />
            <Polygon points="8,5 14,5 17,11 14,17 8,17 11,11" fill="#DC2626" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            CIMB Niaga
          </Text>
        </View>
      );

    case 'ocbc_nyala':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={11} cy={11} r={9.5} fill="#FFFFFF" />
            <Path d="M 5.5 14.5 H 16.5 L 14.8 17 H 7.2 Z" fill="#E11D48" />
            <Path d="M 11 4.5 L 15.5 13 H 6.5 Z" fill="#E11D48" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.4 }]} numberOfLines={1}>
            OCBC
          </Text>
        </View>
      );

    case 'permata_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Polygon points="11,2 20,11 11,20 2,11" fill="#22C55E" />
            <Polygon points="11,5.8 16.2,11 11,16.2 5.8,11" fill="#FFFFFF" />
            <Polygon points="11,8.2 13.8,11 11,13.8 8.2,11" fill="#0F294A" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            Permata
          </Text>
        </View>
      );

    case 'danamon_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={2} y={13} width={4.2} height={7} rx={1.5} fill="#F97316" />
            <Rect x={8.5} y={9} width={4.2} height={11} rx={1.5} fill="#FB923C" />
            <Rect x={15} y={4} width={4.2} height={16} rx={1.5} fill="#FACC15" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            Danamon
          </Text>
        </View>
      );

    case 'btn_bank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Polygon points="11,2 20,8 20,19 2,19 2,8" fill="#FFFFFF" />
            <Polygon points="11,5.5 16.5,9.5 16.5,16.5 5.5,16.5 5.5,9.5" fill="#003B73" />
            <Rect x={9.2} y={11} width={3.6} height={5.5} fill="#EF4444" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.4 }]} numberOfLines={1}>
            BTN
          </Text>
        </View>
      );

    case 'maybank_id':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={0} y={0} width={22} height={22} rx={4.5} fill="#FACC15" />
            <Path
              d="M 5.5 8.5 L 8.2 5.5 L 11 7.2 L 13.8 5.5 L 16.5 8.5 L 15 15.5 L 11 17.5 L 7 15.5 Z"
              fill="#18181B"
            />
            <Circle cx={9} cy={11} r={1.1} fill="#FACC15" />
            <Circle cx={13} cy={11} r={1.1} fill="#FACC15" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            Maybank
          </Text>
        </View>
      );

    case 'bank_mega':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={11} cy={11} r={9.5} fill="#F97316" />
            <Path d="M 6 15.5 V 7.5 L 11 12.5 L 16 7.5 V 15.5" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            Bank Mega
          </Text>
        </View>
      );

    case 'uob_tmrw':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            {[2, 6.5, 11, 15.5, 20].map((x) => (
              <Rect key={x} x={x} y={2.5} width={2.4} height={15} rx={1.2} fill="#EF4444" />
            ))}
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.5 }]} numberOfLines={1}>
            UOB
          </Text>
        </View>
      );

    case 'dbs_digibank':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Polygon
              points="11,1.5 13.4,8.6 20.5,11 13.4,13.4 11,20.5 8.6,13.4 1.5,11 8.6,8.6"
              fill="#DC2626"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            digibank
          </Text>
        </View>
      );

    /* ── E-Wallets ────────────────────────────────────────────────────────── */
    case 'ewallet_gopay':
      return (
        <Image
          source={GOPAY_LOGO_ASSET}
          style={
            isPortrait
              ? styles.gopayPortrait
              : isCompact
                ? styles.gopayCompact
                : styles.gopayLandscape
          }
          resizeMode="contain"
        />
      );

    case 'ewallet_ovo':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 10} height={iconSz} viewBox="0 0 38 18" fill="none">
            <Circle cx={7} cy={9} r={5.2} stroke="#FFFFFF" strokeWidth={2.8} />
            <Path d="M 14.8 3.8 L 19 14.4 L 23.2 3.8" stroke="#FFFFFF" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={31} cy={9} r={5.2} stroke="#FFFFFF" strokeWidth={2.8} />
          </Svg>
        </View>
      );

    case 'ewallet_dana':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            <Path
              d="M 2 6.5 C 6 4, 10 9, 14 6.5 C 17 4.8, 20 5.5, 22 6.5 V 13.5 C 18 16, 14 11, 10 13.5 C 7 15.2, 4 14.5, 2 13.5 Z"
              fill="#FFFFFF"
            />
          </Svg>
          <Text style={[textStyle, { letterSpacing: 0.4, color: '#FFFFFF' }]} numberOfLines={1}>
            DANA
          </Text>
        </View>
      );

    case 'ewallet_shopeepay':
      return (
        <Image
          source={SHOPEEPAY_LOGO_ASSET}
          style={
            isPortrait
              ? styles.shopeepayPortrait
              : isCompact
                ? styles.shopeepayCompact
                : styles.shopeepayLandscape
          }
          resizeMode="contain"
        />
      );

    case 'ewallet_linkaja':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Rect x={1} y={1} width={20} height={20} rx={5} fill="#FFFFFF" />
            <Path d="M 6.5 6.5 V 15.5 H 12.5" stroke="#B91C1C" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={15.2} cy={7.8} r={2} fill="#B91C1C" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25, color: '#FFFFFF' }]} numberOfLines={1}>
            LinkAja
          </Text>
        </View>
      );

    case 'ewallet_astrapay':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Polygon points="11,2.5 19.5,18.5 15,18.5 11,10.5 7,18.5 2.5,18.5" fill="#38BDF8" />
            <Circle cx={11} cy={15.5} r={2.2} fill="#FFFFFF" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            AstraPay
          </Text>
        </View>
      );

    case 'ewallet_isaku':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Circle cx={6.5} cy={11} r={3.2} fill="#EF4444" />
            <Circle cx={11} cy={6.5} r={3.2} fill="#FACC15" />
            <Circle cx={15.5} cy={11} r={3.2} fill="#38BDF8" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.2 }]} numberOfLines={1}>
            i.saku
          </Text>
        </View>
      );

    case 'ewallet_motionpay':
      return (
        <View style={styles.row}>
          <Svg width={iconSz} height={iconSz} viewBox="0 0 22 22" fill="none">
            <Path d="M 3 16 L 7.5 6 L 11 12.5 L 14.5 6 L 19 16" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx={11} cy={5} r={2} fill="#EF4444" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25 }]} numberOfLines={1}>
            MotionPay
          </Text>
        </View>
      );

    /* ── Gold / Investment & Cash ─────────────────────────────────────────── */
    case 'pegadaian_emas':
      return (
        <View style={styles.row}>
          <Svg width={iconSz + 2} height={iconSz} viewBox="0 0 24 20" fill="none">
            {/* Iconic Pegadaian 3 interlocking gold circles */}
            <Circle cx={7.2} cy={10} r={4.2} fill="#E5B94C" />
            <Circle cx={12} cy={6.2} r={4.2} fill="#FDE68A" />
            <Circle cx={16.8} cy={10} r={4.2} fill="#E5B94C" />
            <Line x1={5} y1={16.5} x2={19} y2={16.5} stroke="#FDE68A" strokeWidth={1.8} strokeLinecap="round" />
          </Svg>
          <Text style={[textStyle, { letterSpacing: -0.25, color: '#FEF9EC' }]} numberOfLines={1}>
            Pegadaian
          </Text>
        </View>
      );

    case 'cash_leather':
      return (
        <View style={styles.row}>
          <Banknote size={iconSz} color={skin.accentColor} strokeWidth={2.1} />
          <Text style={[textStyle, { letterSpacing: 0.4, color: skin.primaryText }]} numberOfLines={1}>
            Cash
          </Text>
        </View>
      );

    /* ── Generic Category Marks ───────────────────────────────────────────── */
    case 'generic_credit':
      return (
        <View style={styles.row}>
          <CreditCard size={iconSz} color={skin.accentColor} strokeWidth={2.1} />
          <Text style={[textStyle, { letterSpacing: 0.2 }]} numberOfLines={1}>
            Credit
          </Text>
        </View>
      );

    case 'generic_ewallet':
      return (
        <View style={styles.row}>
          <Smartphone size={iconSz} color={skin.accentColor} strokeWidth={2.1} />
          <Text style={[textStyle, { letterSpacing: -0.1 }]} numberOfLines={1}>
            E-Wallet
          </Text>
        </View>
      );

    case 'generic_emoney':
      return (
        <View style={styles.row}>
          <ContactlessCardIcon size={iconSz} color={skin.accentColor} />
          <Text style={[textStyle, { fontStyle: 'italic', letterSpacing: -0.2 }]} numberOfLines={1}>
            e-Money
          </Text>
        </View>
      );

    case 'generic_investment':
      return (
        <View style={styles.row}>
          <TrendingUp size={iconSz} color={skin.accentColor} strokeWidth={2.2} />
          <Text style={[textStyle, { letterSpacing: -0.1 }]} numberOfLines={1}>
            Investment
          </Text>
        </View>
      );

    case 'generic_bank':
    default:
      return (
        <View style={styles.row}>
          <Building2 size={iconSz - 1} color={skin.accentColor} strokeWidth={2.1} />
          <Text style={[textStyle, { letterSpacing: 0.2 }]} numberOfLines={1}>
            {skin.brandWordmark || 'Bank'}
          </Text>
        </View>
      );
  }
});

CardBrandLogo.displayName = 'CardBrandLogo';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  rowTight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  mandiriEmoneyWrap: {
    alignItems: 'flex-start',
    gap: 1,
  },
  wordmark: {
    fontFamily: FontFamily.sans,
    fontWeight: '800',
    includeFontPadding: false,
  },
  jagoPortrait: {
    width: 48,
    height: 21,
  },
  jagoCompact: {
    width: 60,
    height: 26,
    marginBottom: -2,
  },
  jagoLandscape: {
    width: 88,
    height: 38,
    marginBottom: -3,
  },
  bluPortrait: {
    width: 34,
    height: 15,
  },
  bluCompact: {
    width: 38,
    height: 17,
  },
  bluLandscape: {
    width: 54,
    height: 24,
  },
  bcaPortrait: {
    width: 60,
    height: 20,
  },
  bcaCompact: {
    width: 66,
    height: 22,
  },
  bcaLandscape: {
    width: 84,
    height: 28,
  },
  seabankPortrait: {
    width: 67,
    height: 22,
  },
  seabankCompact: {
    width: 73,
    height: 24,
  },
  seabankLandscape: {
    width: 91,
    height: 30,
  },
  bniPortrait: {
    width: 60,
    height: 18,
  },
  bniCompact: {
    width: 66,
    height: 20,
  },
  bniLandscape: {
    width: 82,
    height: 25,
  },
  shopeepayPortrait: {
    width: 86,
    height: 18,
  },
  shopeepayCompact: {
    width: 96,
    height: 20,
  },
  shopeepayLandscape: {
    width: 115,
    height: 24,
  },
  gopayPortrait: {
    width: 76,
    height: 18,
  },
  gopayCompact: {
    width: 84,
    height: 20,
  },
  gopayLandscape: {
    width: 105,
    height: 25,
  },
  tapcashPortrait: {
    width: 89,
    height: 17,
  },
  tapcashCompact: {
    width: 99,
    height: 19,
  },
  tapcashLandscape: {
    width: 120,
    height: 23,
  },
});
