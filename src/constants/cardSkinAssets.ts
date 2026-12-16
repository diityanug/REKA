import { ImageSourcePropType } from 'react-native';
import { CardSkinId } from './cardSkins';

/**
 * Drop-in slot for 1:1 official card artwork PNG/WebP files placed in `assets/cards/`.
 * Export clean card front images at 1012x638px (1.586:1 ISO ID-1), place them in `assets/cards/`,
 * and uncomment the corresponding `require(...)` entry below.
 */
export const CARD_SKIN_ASSETS: Partial<Record<CardSkinId, ImageSourcePropType>> = {
  // bca_paspor_blue: require('../../assets/cards/bca_paspor_blue.webp'),
  // bca_paspor_gold: require('../../assets/cards/bca_paspor_gold.webp'),
  // bca_paspor_platinum: require('../../assets/cards/bca_paspor_platinum.webp'),
  // blu_debit: require('../../assets/cards/blu_debit.webp'),
  // jago_visa_purple: require('../../assets/cards/jago_visa_purple.webp'),
  // jago_visa_yellow: require('../../assets/cards/jago_visa_yellow.webp'),
  // krom_visa: require('../../assets/cards/krom_visa.webp'),
  // mandiri_emoney: require('../../assets/cards/mandiri_emoney.webp'),
  // bca_flazz_gen2: require('../../assets/cards/bca_flazz_gen2.webp'),
  // bni_tapcash: require('../../assets/cards/bni_tapcash.webp'),
  // pegadaian_emas: require('../../assets/cards/pegadaian_emas.webp'),
};
