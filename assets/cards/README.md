# REKA 1:1 Card Artwork Drop-In Folder

To render 1:1 official card photos inside the Apple Wallet Stack:

1. Crop the clean front face of each card at **ISO/IEC 7810 ID-1 (`1.586:1`)**, exported at **`1012 × 638 px`** (`.webp` or `.png`).
2. Remove/clean any dummy card numbers (`4123 ...`) or dummy cardholder names so REKA's live overlay remains crisp.
3. Save files using the skin IDs in `src/constants/cardSkins.ts`:
   - `bca_paspor_blue.webp`
   - `bca_paspor_gold.webp`
   - `bca_paspor_platinum.webp`
   - `blu_debit.webp`
   - `jago_visa_purple.webp`
   - `jago_visa_yellow.webp`
   - `krom_visa.webp`
   - `mandiri_emoney.webp`
   - `bca_flazz_gen2.webp`
   - `bni_tapcash.webp`
   - `pegadaian_emas.webp`
4. Uncomment the corresponding `require('../../assets/cards/...')` line in `src/constants/cardSkinAssets.ts`.
