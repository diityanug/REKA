import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

export interface ApduChannel {
  transceive(command: number[]): Promise<number[]>;
}

export type EmoneyCardIssuer =
  | 'mandiri'
  | 'flazz'
  | 'tapcash'
  | 'brizzi'
  | 'jakcard'
  | 'unknown';

export interface EmoneyChipTransaction {
  date: string;
  timestampMs: number;
  amount: number;
  type: 'Top Up' | 'Payment';
  location?: string;
}

export interface EmoneyCardReadResult {
  issuer: EmoneyCardIssuer;
  cardName: string;
  skinId: string;
  cardNumber: string;
  uid: string;
  balance: number;
  balanceKnown: boolean;
  recentTransactions: EmoneyChipTransaction[];
  debugLog: string;
}

interface NfcAvailability {
  supported: boolean;
  enabled: boolean;
  reason?: 'not_native' | 'unsupported' | 'disabled';
}

export interface NfcScanOutcome {
  status: 'ok' | 'unrecognized' | 'cancelled' | 'tag_lost' | 'unsupported' | 'disabled' | 'error';
  card?: EmoneyCardReadResult;
  uid?: string;
  debugLog?: string;
  errorMessage?: string;
}

/** Bank Indonesia maximum registered e-money balance cap (Rp 20,000,000). */
export const MAX_PLAUSIBLE_EMONEY_BALANCE = 20_000_000;
/** Max plausible single contactless e-money transaction (guards against corrupt/unsigned-overflow bytes). */
const MAX_PLAUSIBLE_CHIP_TX_AMOUNT = 10_000_000;
const MAX_CHIP_HISTORY_ENTRIES = 10;
const MIN_PLAUSIBLE_TX_YEAR = 2015;

/**
 * Android NfcAdapter reader-mode flags for ISO-DEP e-money cards:
 * FLAG_READER_NFC_A (0x01) | FLAG_READER_NFC_B (0x02) | FLAG_READER_SKIP_NDEF_CHECK (0x80).
 * Skipping Android's automatic NDEF probe prevents OS-level disruption of non-NDEF smartcards.
 */
const ANDROID_READER_MODE_FLAGS = 0x01 | 0x02 | 0x80;

export class NfcTransportError extends Error {
  debugLog: string;
  constructor(message: string, debugLog = '') {
    super(message);
    this.name = 'NfcTransportError';
    this.debugLog = debugLog;
  }
}

export function bytesToHex(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/\s+/g, '');
  const out: number[] = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    out.push(parseInt(clean.slice(i, i + 2), 16) & 0xff);
  }
  return out;
}

export function formatEmoneyCardNumber(raw: string): string {
  const digits = (raw || '').replace(/\D+/g, '');
  if (digits.length === 16) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8, 12)} ${digits.slice(12, 16)}`;
  }
  return digits;
}

function hasStatusWord(resp: number[], sw1: number, sw2: number): boolean {
  if (!resp || resp.length < 2) return false;
  return (
    (resp[resp.length - 2] & 0xff) === (sw1 & 0xff) &&
    (resp[resp.length - 1] & 0xff) === (sw2 & 0xff)
  );
}

function isIsoSuccess(resp: number[]): boolean {
  return hasStatusWord(resp, 0x90, 0x00);
}

function getIsoMoreDataLength(resp: number[]): number | null {
  if (!resp || resp.length < 2) return null;
  if ((resp[resp.length - 2] & 0xff) === 0x61) {
    return resp[resp.length - 1] & 0xff;
  }
  return null;
}

function isSelectAccepted(resp: number[]): boolean {
  return isIsoSuccess(resp) || getIsoMoreDataLength(resp) !== null;
}

function isDesfireSuccess(resp: number[]): boolean {
  return hasStatusWord(resp, 0x91, 0x00);
}

function payloadOf(resp: number[]): number[] {
  return resp.length >= 2 ? resp.slice(0, resp.length - 2) : [];
}

function readUint32BE(bytes: number[], offset: number): number {
  return (
    (((bytes[offset] & 0xff) << 24) >>> 0) +
    ((bytes[offset + 1] & 0xff) << 16) +
    ((bytes[offset + 2] & 0xff) << 8) +
    (bytes[offset + 3] & 0xff)
  );
}

function readUint32LE(bytes: number[], offset: number): number {
  return (
    (bytes[offset] & 0xff) +
    ((bytes[offset + 1] & 0xff) << 8) +
    ((bytes[offset + 2] & 0xff) << 16) +
    (((bytes[offset + 3] & 0xff) << 24) >>> 0)
  );
}

function readUint24BE(bytes: number[], offset: number): number {
  return (
    ((bytes[offset] & 0xff) << 16) +
    ((bytes[offset + 1] & 0xff) << 8) +
    (bytes[offset + 2] & 0xff)
  );
}

/** Signed 24-bit Big-Endian two's complement integer (used by CEPAS / BNI TapCash). */
export function readInt24BE(bytes: number[], offset: number): number {
  const raw = readUint24BE(bytes, offset);
  return (raw & 0x800000) !== 0 ? raw - 0x1000000 : raw;
}

function readUint24LE(bytes: number[], offset: number): number {
  return (
    (bytes[offset] & 0xff) +
    ((bytes[offset + 1] & 0xff) << 8) +
    ((bytes[offset + 2] & 0xff) << 16)
  );
}

function isPlausibleChipTx(timestampMs: number, amount: number): boolean {
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_PLAUSIBLE_CHIP_TX_AMOUNT) {
    return false;
  }
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return false;
  const d = new Date(timestampMs);
  if (!Number.isFinite(d.getTime())) return false;
  const year = d.getUTCFullYear();
  const maxYear = new Date().getUTCFullYear() + 2;
  return year >= MIN_PLAUSIBLE_TX_YEAR && year <= maxYear;
}

function formatWibDateTime(timestampMs: number): string {
  const wib = new Date(timestampMs + 7 * 60 * 60 * 1000);
  if (!Number.isFinite(wib.getTime())) return '';
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[wib.getUTCMonth()] || 'Jan';
  const yyyy = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm}`;
}

function normalizeChipHistory(items: EmoneyChipTransaction[]): EmoneyChipTransaction[] {
  const seen = new Set<string>();
  const valid: EmoneyChipTransaction[] = [];
  for (const item of items) {
    if (!isPlausibleChipTx(item.timestampMs, item.amount)) continue;
    const key = `${item.timestampMs}_${item.amount}_${item.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push({
      ...item,
      date: item.date || formatWibDateTime(item.timestampMs),
    });
  }
  valid.sort((a, b) => b.timestampMs - a.timestampMs);
  return valid.slice(0, MAX_CHIP_HISTORY_ENTRIES);
}

/** Non-fatal APDU read with 61 XX GET RESPONSE chaining for optional chip history logs. */
async function transceiveHistoryBestEffort(
  channel: ApduChannel,
  cmd: number[]
): Promise<number[]> {
  let resp = await channel.transceive(cmd);
  let moreLen = getIsoMoreDataLength(resp);
  if (moreLen === null) return resp;

  const combinedPayload = [...payloadOf(resp)];
  let guard = 0;
  while (moreLen !== null && guard < 4) {
    guard += 1;
    const next = await channel.transceive([0x00, 0xc0, 0x00, 0x00, moreLen]);
    combinedPayload.push(...payloadOf(next));
    resp = next;
    moreLen = getIsoMoreDataLength(next);
  }
  const sw = resp.length >= 2 ? resp.slice(resp.length - 2) : [];
  return [...combinedPayload, ...sw];
}

function extractValid16DigitCardNumber(hexCandidate: string): string {
  const clean = (hexCandidate || '').trim();
  if (/^\d{16}$/.test(clean) && !/^0{16}$/.test(clean)) {
    return clean;
  }
  return '';
}

function extractAscii16Digits(bytes: number[]): string {
  const ascii = bytes
    .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ' '))
    .join('');
  const match = ascii.match(/\b(\d{16})\b/);
  return match ? extractValid16DigitCardNumber(match[1]) : '';
}

function isLikelyTransportError(err: unknown): boolean {
  if (err instanceof NfcTransportError) return true;
  const msg = String((err as any)?.message || err || '');
  return /tag.*lost|connection.*lost|ioexception|transceive|not connected|no reference|session invalidated|cancel/i.test(
    msg
  );
}

async function transceiveStrict(
  channel: ApduChannel,
  cmd: number[],
  logs: string[],
  label: string
): Promise<number[]> {
  try {
    const resp = await channel.transceive(cmd);
    logs.push(`${label} -> ${bytesToHex(resp)}`);
    return resp;
  } catch (err: any) {
    const msg = String(err?.message || err || 'transceive failed');
    logs.push(`${label} ERR: ${msg}`);
    if (isLikelyTransportError(err)) {
      throw new NfcTransportError(msg, logs.join('\n'));
    }
    throw err;
  }
}

async function transceiveWithGetResponse(
  channel: ApduChannel,
  cmd: number[],
  logs: string[],
  label: string
): Promise<number[]> {
  let resp = await transceiveStrict(channel, cmd, logs, label);
  let moreLen = getIsoMoreDataLength(resp);
  if (moreLen === null) return resp;

  const combinedPayload = [...payloadOf(resp)];
  let guard = 0;
  while (moreLen !== null && guard < 4) {
    guard += 1;
    const next = await transceiveStrict(
      channel,
      [0x00, 0xc0, 0x00, 0x00, moreLen],
      logs,
      `${label} GET_RESP`
    );
    combinedPayload.push(...payloadOf(next));
    resp = next;
    moreLen = getIsoMoreDataLength(next);
  }

  const sw = resp.length >= 2 ? resp.slice(resp.length - 2) : [];
  return [...combinedPayload, ...sw];
}

async function selectAid(
  channel: ApduChannel,
  aid: number[],
  logs: string[],
  options?: { preferCase4?: boolean }
): Promise<boolean> {
  const aidHex = bytesToHex(aid);
  const case3 = [0x00, 0xa4, 0x04, 0x00, aid.length, ...aid];
  const case4 = [0x00, 0xa4, 0x04, 0x00, aid.length, ...aid, 0x00];

  const primary = options?.preferCase4 ? case4 : case3;
  const fallback = options?.preferCase4 ? case3 : case4;
  const primaryLabel = options?.preferCase4 ? `SEL4 ${aidHex}` : `SEL3 ${aidHex}`;
  const fallbackLabel = options?.preferCase4 ? `SEL3 ${aidHex}` : `SEL4 ${aidHex}`;

  const firstResp = await transceiveStrict(channel, primary, logs, primaryLabel);
  if (isSelectAccepted(firstResp)) {
    return true;
  }

  // If the card clearly reported 6A82 (Applet Not Found), skip duplicate Case-3/Case-4 retry.
  // Retry the alternate length framing when a card responds with wrong length (6700/6Cxx) or similar.
  if (hasStatusWord(firstResp, 0x6a, 0x82)) {
    return false;
  }

  const secondResp = await transceiveStrict(channel, fallback, logs, fallbackLabel);
  return isSelectAccepted(secondResp);
}

export function sanitizeEmoneyReadResult(card: EmoneyCardReadResult): EmoneyCardReadResult {
  const cleanHistory = normalizeChipHistory(card.recentTransactions || []);
  if (
    card.balanceKnown &&
    (!Number.isFinite(card.balance) ||
      card.balance < 0 ||
      card.balance > MAX_PLAUSIBLE_EMONEY_BALANCE)
  ) {
    return {
      ...card,
      balance: 0,
      balanceKnown: false,
      recentTransactions: cleanHistory,
      debugLog: `${card.debugLog}\nBalance outside plausible limit: ${card.balance}`,
    };
  }
  return {
    ...card,
    recentTransactions: cleanHistory,
  };
}

// ---------------------------------------------------------------------------
// 1. Mandiri e-Money / e-Toll
// ---------------------------------------------------------------------------
async function tryParseMandiri(
  channel: ApduChannel,
  uid: string,
  logs: string[]
): Promise<EmoneyCardReadResult | null> {
  const STANDARD_AID = [0xa0, 0x00, 0x00, 0x00, 0x18, 0x30, 0x00, 0x01];
  const FALLBACK_AID = [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01];

  const selected =
    (await selectAid(channel, STANDARD_AID, logs)) ||
    (await selectAid(channel, FALLBACK_AID, logs));
  if (!selected) return null;

  logs.push('Detected: Mandiri e-Money');
  let balance: number | null = null;
  let cardNumber = '';

  // Read card number via 00 B3 00 00 3F (first 8 bytes BCD)
  try {
    const respInfo = await transceiveWithGetResponse(
      channel,
      [0x00, 0xb3, 0x00, 0x00, 0x3f],
      logs,
      'Mandiri 00B3'
    );
    if (isIsoSuccess(respInfo) && payloadOf(respInfo).length >= 8) {
      cardNumber = extractValid16DigitCardNumber(bytesToHex(respInfo.slice(0, 8)));
    }
  } catch (err) {
    if (err instanceof NfcTransportError) throw err;
  }

  // Primary balance: Record 1 SFI 4 (bytes 12..15 Big-Endian)
  try {
    const respRec = await transceiveWithGetResponse(
      channel,
      [0x00, 0xb2, 0x01, 0x04, 0x00],
      logs,
      'Mandiri Rec1'
    );
    if (isIsoSuccess(respRec) && payloadOf(respRec).length >= 16) {
      balance = readUint32BE(respRec, 12);
    }
  } catch (err) {
    if (err instanceof NfcTransportError) throw err;
  }

  // Fallback balance: 00 B5 00 00 0A (bytes 0..3 Little-Endian)
  if (balance === null) {
    try {
      const respDirect = await transceiveWithGetResponse(
        channel,
        [0x00, 0xb5, 0x00, 0x00, 0x0a],
        logs,
        'Mandiri 00B5'
      );
      if (isIsoSuccess(respDirect) && payloadOf(respDirect).length >= 4) {
        balance = readUint32LE(respDirect, 0);
      }
    } catch (err) {
      if (err instanceof NfcTransportError) throw err;
    }
  }

  // Optional read-only chip log (up to 10 entries; never fails valid card balance if tag moves)
  const history: EmoneyChipTransaction[] = [];
  try {
    let rawHex = '';
    for (let i = 0; i < 10; i += 1) {
      const resp = await transceiveHistoryBestEffort(channel, [0x00, 0xd1, i, 0x00, 0x00]);
      if (!isIsoSuccess(resp)) break;
      const data = payloadOf(resp);
      if (data.length === 0 || data.every((b) => b === 0)) break;
      rawHex += bytesToHex(data);
    }
    if (rawHex.length > 0 && rawHex.length % 48 === 0) {
      for (let j = 0; j < rawHex.length; j += 48) {
        const rec = rawHex.slice(j, j + 48);
        const dd = parseInt(rec.slice(0, 2), 10);
        const mm = parseInt(rec.slice(2, 4), 10);
        const yy = parseInt(rec.slice(4, 6), 10) + 2000;
        const hh = parseInt(rec.slice(6, 8), 10);
        const min = parseInt(rec.slice(8, 10), 10);
        const ss = parseInt(rec.slice(10, 12), 10);
        if (
          mm < 1 || mm > 12 || dd < 1 || dd > 31 ||
          hh < 0 || hh > 23 || min < 0 || min > 59 || ss < 0 || ss > 59
        ) {
          continue;
        }
        const utcMs = Date.UTC(yy, mm - 1, dd, hh - 7, min, ss);
        const typeInt = parseInt(rec.slice(28, 32), 10) || 0;
        const amtBytes = hexToBytes(rec.slice(32, 40));
        const amount = amtBytes.length === 4 ? readUint32LE(amtBytes, 0) : 0;
        const termBytes = hexToBytes(rec.slice(14, 28));
        const termAscii = termBytes
          .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ''))
          .join('')
          .trim();
        if (isPlausibleChipTx(utcMs, amount)) {
          history.push({
            date: formatWibDateTime(utcMs),
            timestampMs: utcMs,
            amount,
            type: typeInt === 100 ? 'Top Up' : 'Payment',
            location: termAscii.length >= 3 ? termAscii : undefined,
          });
        }
      }
    }
  } catch (err: any) {
    logs.push(`Mandiri Hist ERR: ${err?.message || 'err'}`);
  }

  return {
    issuer: 'mandiri',
    cardName: 'Mandiri e-Money',
    skinId: 'mandiri_emoney',
    cardNumber,
    uid,
    balance: balance ?? 0,
    balanceKnown: balance !== null,
    recentTransactions: normalizeChipHistory(history),
    debugLog: logs.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 2. BNI TapCash
// ---------------------------------------------------------------------------
async function tryParseTapCash(
  channel: ApduChannel,
  uid: string,
  logs: string[]
): Promise<EmoneyCardReadResult | null> {
  // Authentic BNI TapCash DF ("BNI" = 42 4E 49), Purse Applet, and legacy CEPAS fallback
  const BNI_DF_AID = [0xa0, 0x00, 0x42, 0x4e, 0x49, 0x10, 0x00, 0x01];
  const BNI_PURSE_AID = [0xa0, 0x00, 0x42, 0x4e, 0x49, 0x99, 0x99, 0x99];
  const LEGACY_AID = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];

  let selected = false;
  if (await selectAid(channel, BNI_DF_AID, logs)) {
    selected = true;
    // Standard BNI TapCash selects Purse Applet (A000424E49999999) right after outer DF
    const purseSelected = await selectAid(channel, BNI_PURSE_AID, logs);
    if (!purseSelected) {
      await selectAid(channel, BNI_DF_AID, logs);
    }
  } else if (await selectAid(channel, BNI_PURSE_AID, logs)) {
    selected = true;
  } else if (await selectAid(channel, LEGACY_AID, logs, { preferCase4: true })) {
    selected = true;
  }

  if (!selected) return null;

  logs.push('Detected: BNI TapCash');
  let balance: number | null = null;
  let cardNumber = '';

  try {
    const resp = await transceiveWithGetResponse(
      channel,
      [0x90, 0x32, 0x03, 0x00, 0x00],
      logs,
      'TapCash Bal'
    );
    const data = payloadOf(resp);
    if (isIsoSuccess(resp) && data.length >= 5) {
      // Bytes 2..4 are 24-bit signed big-endian balance (bit 23 set indicates negative overdraft)
      const raw24 = readUint24BE(data, 2);
      balance = (data[2] & 0x80) !== 0 ? 0 : raw24;
      if (data.length >= 16) {
        cardNumber = extractValid16DigitCardNumber(bytesToHex(data.slice(8, 16)));
      }
    }
  } catch (err) {
    if (err instanceof NfcTransportError) throw err;
  }

  // Optional read-only chip log (CEPAS 16-byte records with signed 24-bit amount; up to 10 entries)
  const history: EmoneyChipTransaction[] = [];
  try {
    const EPOCH_1995_WIB_UTC_MS = Date.UTC(1995, 0, 1, -7, 0, 0);
    for (let i = 0; i <= MAX_CHIP_HISTORY_ENTRIES; i += 1) {
      const resp = await transceiveHistoryBestEffort(channel, [
        0x90, 0x32, 0x01, 0x00, 0x01, i, 0x00,
      ]);
      const data = payloadOf(resp);
      if (!isIsoSuccess(resp) || data.length < 16) {
        if (i === 0) continue; // Some TapCash applets index records starting at 1
        break;
      }
      // Bytes 1..3 are signed 24-bit big-endian two's complement (negative = debit/payment, positive = top-up/credit)
      const signedAmount = readInt24BE(data, 1);
      const absAmount = Math.abs(signedAmount);
      const secs = readUint32BE(data, 4);
      const utcMs = EPOCH_1995_WIB_UTC_MS + secs * 1000;
      if (isPlausibleChipTx(utcMs, absAmount)) {
        history.push({
          date: formatWibDateTime(utcMs),
          timestampMs: utcMs,
          amount: absAmount,
          type: signedAmount > 0 ? 'Top Up' : 'Payment',
        });
      }
    }
  } catch (err: any) {
    logs.push(`TapCash Hist ERR: ${err?.message || 'err'}`);
  }

  return {
    issuer: 'tapcash',
    cardName: 'BNI TapCash',
    skinId: 'bni_tapcash',
    cardNumber,
    uid,
    balance: balance ?? 0,
    balanceKnown: balance !== null,
    recentTransactions: normalizeChipHistory(history),
    debugLog: logs.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 3. BRI BRIZZI (DESFire wrapped APDUs)
// ---------------------------------------------------------------------------
async function tryParseBrizzi(
  channel: ApduChannel,
  uid: string,
  logs: string[]
): Promise<EmoneyCardReadResult | null> {
  const respSel = await transceiveStrict(
    channel,
    [0x90, 0x5a, 0x00, 0x00, 0x03, 0x01, 0x00, 0x00, 0x00],
    logs,
    'BRIZZI SEL'
  );
  if (!isDesfireSuccess(respSel) && !isIsoSuccess(respSel)) return null;

  // Read public card metadata file 0x00 first (contains 16-digit PAN on BRIZZI cards)
  let cardNumber = '';
  try {
    const respInfo = await transceiveStrict(
      channel,
      [0x90, 0xbd, 0x00, 0x00, 0x07, 0x00, 0x00, 0x00, 0x00, 0x17, 0x00, 0x00, 0x00],
      logs,
      'BRIZZI Info'
    );
    if (isDesfireSuccess(respInfo) && payloadOf(respInfo).length >= 11) {
      cardNumber = extractValid16DigitCardNumber(bytesToHex(respInfo.slice(3, 11)));
    }
  } catch (err) {
    if (err instanceof NfcTransportError) throw err;
  }

  const respBal = await transceiveStrict(
    channel,
    [0x90, 0x6c, 0x00, 0x00, 0x01, 0x00, 0x00],
    logs,
    'BRIZZI Bal'
  );
  const balanceReadable = isDesfireSuccess(respBal) && payloadOf(respBal).length >= 4;

  // If balance is auth-locked (e.g. 91AE) and no BRIZZI PAN was read, avoid false-positive on generic DESFire tags
  if (!balanceReadable && !cardNumber) {
    return null;
  }

  logs.push('Detected: BRI BRIZZI');
  if (!balanceReadable) {
    return {
      issuer: 'brizzi',
      cardName: 'BRI BRIZZI',
      skinId: 'bri_brizzi',
      cardNumber,
      uid,
      balance: 0,
      balanceKnown: false,
      recentTransactions: [],
      debugLog: logs.join('\n'),
    };
  }

  const balance = readUint32LE(respBal, 0);
  const history: EmoneyChipTransaction[] = [];
  try {
    const logStart = await channel.transceive([
      0x90, 0xbb, 0x00, 0x00, 0x07, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ]);
    let rawHex = '';
    if (isDesfireSuccess(logStart) || hasStatusWord(logStart, 0x91, 0xaf)) {
      rawHex += bytesToHex(payloadOf(logStart));
      let more = hasStatusWord(logStart, 0x91, 0xaf);
      let guard = 0;
      while (more && guard < 12) {
        guard += 1;
        const next = await channel.transceive([0x90, 0xaf, 0x00, 0x00, 0x00]);
        if (next.length >= 2 && (next[next.length - 2] & 0xff) === 0x91) {
          more = hasStatusWord(next, 0x91, 0xaf);
          rawHex += bytesToHex(payloadOf(next));
        } else {
          break;
        }
      }
    }
    if (rawHex.length > 0 && rawHex.length % 64 === 0) {
      for (let i = 0; i < rawHex.length; i += 64) {
        const rec = rawHex.slice(i, i + 64);
        const hh = parseInt(rec.slice(32, 34), 16);
        const min = parseInt(rec.slice(34, 36), 16);
        const ss = parseInt(rec.slice(36, 38), 16);
        const dd = parseInt(rec.slice(38, 40), 16);
        const mm = parseInt(rec.slice(40, 42), 16);
        const yy = parseInt(rec.slice(42, 44), 16) + 2000;
        const typeHex = rec.slice(44, 46).toUpperCase();
        const amtBytes = hexToBytes(rec.slice(46, 52));
        const amount = amtBytes.length === 3 ? readUint24LE(amtBytes, 0) : 0;
        if (
          mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 &&
          hh >= 0 && hh <= 23 && min >= 0 && min <= 59 && ss >= 0 && ss <= 59
        ) {
          const utcMs = Date.UTC(yy, mm - 1, dd, hh - 7, min, ss);
          if (isPlausibleChipTx(utcMs, amount)) {
            history.push({
              date: formatWibDateTime(utcMs),
              timestampMs: utcMs,
              amount,
              type: typeHex === 'EC' || typeHex === 'ED' ? 'Top Up' : 'Payment',
            });
          }
        }
      }
    }
  } catch (err: any) {
    logs.push(`BRIZZI Hist ERR: ${err?.message || 'err'}`);
  }

  return {
    issuer: 'brizzi',
    cardName: 'BRI BRIZZI',
    skinId: 'bri_brizzi',
    cardNumber,
    uid,
    balance,
    balanceKnown: true,
    recentTransactions: normalizeChipHistory(history),
    debugLog: logs.join('\n'),
  };
}

// ---------------------------------------------------------------------------
// 4. BCA Flazz (Gen 2 & Gen 1)
// ---------------------------------------------------------------------------
async function tryParseFlazz(
  channel: ApduChannel,
  uid: string,
  logs: string[]
): Promise<EmoneyCardReadResult | null> {
  const FLAZZ_GEN2_AID = [0xa0, 0x00, 0x00, 0x00, 0x18, 0x0f, 0x00, 0x00, 0x01, 0x80, 0x01];
  const FLAZZ_GEN1_AID = [0xa0, 0x00, 0x00, 0x00, 0x03, 0x86, 0x98, 0x07, 0x01];

  if (await selectAid(channel, FLAZZ_GEN2_AID, logs)) {
    logs.push('Detected: BCA Flazz');
    let cardNumber = '';
    let isGen2 = true;

    const respEf = await transceiveStrict(
      channel,
      [0x00, 0xa4, 0x01, 0x00, 0x02, 0x02, 0x00],
      logs,
      'Flazz EF0200'
    );
    if (isIsoSuccess(respEf)) {
      const respInfo = await transceiveWithGetResponse(
        channel,
        [0x00, 0xb0, 0x81, 0x00, 0x8e],
        logs,
        'Flazz Info'
      );
      if (isIsoSuccess(respInfo)) {
        isGen2 = respInfo.length > 4 && (respInfo[3] & 0xff) === 0x00;
        cardNumber = extractAscii16Digits(payloadOf(respInfo));

        const respBal = await transceiveStrict(
          channel,
          [0x80, 0x32, 0x00, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00],
          logs,
          'Flazz Bal'
        );
        const balanceKnown = respBal.length >= 5 && isIsoSuccess(respBal);
        const balance = balanceKnown ? readUint24BE(respBal, 1) : 0;

        const history: EmoneyChipTransaction[] = [];
        if (balanceKnown) {
          try {
            await channel.transceive([0x00, 0x00, 0x40, 0x0b, 0x00, 0x00, 0x04, 0x02, 0x00, 0x00]);
            const rawLogs: number[][] = [];
            for (const sfi of [0x84, 0x85]) {
              for (let i = 0; i < 6; i += 1) {
                const resp = await transceiveHistoryBestEffort(channel, [
                  0x00, 0xb0, sfi, (i * 15) & 0xff, 0x3c,
                ]);
                if (isIsoSuccess(resp) && resp.length >= 62) {
                  rawLogs.push(payloadOf(resp));
                } else {
                  break;
                }
              }
            }
            for (const rec of rawLogs) {
              if (rec.length < 60) continue;
              const typeInt = ((rec[0] & 0xff) << 8) | (rec[1] & 0xff);
              const amount = readUint24BE(rec, 6);
              const timeSecs = readUint32BE(rec, 38);
              const utcMs = timeSecs * 1000;
              const locAscii = rec
                .slice(30, 38)
                .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ''))
                .join('')
                .trim();
              if (isPlausibleChipTx(utcMs, amount)) {
                history.push({
                  date: formatWibDateTime(utcMs),
                  timestampMs: utcMs,
                  amount,
                  type: typeInt === 1024 ? 'Payment' : 'Top Up',
                  location: locAscii.length >= 2 ? locAscii : undefined,
                });
              }
            }
          } catch (err: any) {
            logs.push(`Flazz Hist ERR: ${err?.message || 'err'}`);
          }
        }

        return {
          issuer: 'flazz',
          cardName: isGen2 ? 'BCA Flazz Gen 2' : 'BCA Flazz Gen 1',
          skinId: 'bca_flazz_gen2',
          cardNumber,
          uid,
          balance,
          balanceKnown,
          recentTransactions: normalizeChipHistory(history),
          debugLog: logs.join('\n'),
        };
      }
    }

    // Flazz AID matched even though balance read was protected on this chip generation
    return {
      issuer: 'flazz',
      cardName: 'BCA Flazz',
      skinId: 'bca_flazz_gen2',
      cardNumber,
      uid,
      balance: 0,
      balanceKnown: false,
      recentTransactions: [],
      debugLog: logs.join('\n'),
    };
  }

  if (await selectAid(channel, FLAZZ_GEN1_AID, logs)) {
    logs.push('Detected: BCA Flazz Gen 1 (Legacy Protected)');
    return {
      issuer: 'flazz',
      cardName: 'BCA Flazz Gen 1',
      skinId: 'bca_flazz_gen2',
      cardNumber: '',
      uid,
      balance: 0,
      balanceKnown: false,
      recentTransactions: [],
      debugLog: logs.join('\n'),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// 5. Bank DKI JakCard
// ---------------------------------------------------------------------------
async function tryParseJakCard(
  channel: ApduChannel,
  uid: string,
  logs: string[]
): Promise<EmoneyCardReadResult | null> {
  const JAKCARD_AID = [
    0x31, 0x54, 0x49, 0x43, 0x2e, 0x49, 0x43, 0x41, 0x53, 0x48, 0x30, 0x31, 0x01, 0x01,
  ];

  if (!(await selectAid(channel, JAKCARD_AID, logs, { preferCase4: true }))) {
    return null;
  }

  logs.push('Detected: Bank DKI JakCard');
  let balance: number | null = null;
  try {
    const respBal = await transceiveWithGetResponse(
      channel,
      [0x90, 0x4c, 0x00, 0x00, 0x04],
      logs,
      'JakCard Bal'
    );
    if (isIsoSuccess(respBal) && respBal.length >= 6) {
      balance = readUint32BE(respBal, 0);
    }
  } catch (err) {
    if (err instanceof NfcTransportError) throw err;
  }

  return {
    issuer: 'jakcard',
    cardName: 'Bank DKI JakCard',
    skinId: 'dki_jakcard',
    cardNumber: '',
    uid,
    balance: balance ?? 0,
    balanceKnown: balance !== null,
    recentTransactions: [],
    debugLog: logs.join('\n'),
  };
}

/**
 * Probes an ISO-DEP APDU channel across supported Indonesian contactless e-money cards
 * strictly in read-only mode (no write/debit/credit commands are ever sent).
 * Transport-layer disconnects throw NfcTransportError so callers never misreport them
 * as unrecognized cards.
 */
export async function parseEmoneyCardChannel(
  channel: ApduChannel,
  uid: string
): Promise<{ card: EmoneyCardReadResult | null; debugLog: string }> {
  const logs: string[] = [`UID: ${uid || 'unknown'}`];
  const parsers = [
    tryParseMandiri,
    tryParseTapCash,
    tryParseBrizzi,
    tryParseFlazz,
    tryParseJakCard,
  ];

  for (const parser of parsers) {
    const result = await parser(channel, uid, logs);
    if (result) {
      const safe = sanitizeEmoneyReadResult(result);
      return { card: safe, debugLog: safe.debugLog };
    }
  }

  return { card: null, debugLog: logs.join('\n') };
}

// ---------------------------------------------------------------------------
// Native react-native-nfc-manager runtime bridge (lazy-safe for Expo Go / Web)
// ---------------------------------------------------------------------------
type NfcManagerModule = typeof import('react-native-nfc-manager');
let nfcStarted = false;

function hasNativeNfcModule(): boolean {
  if (Platform.OS === 'web') return false;
  try {
    const turbo =
      typeof TurboModuleRegistry?.get === 'function'
        ? TurboModuleRegistry.get('NfcManager')
        : null;
    const legacy = (NativeModules as Record<string, unknown> | undefined)?.NfcManager ?? null;
    return Boolean(turbo || legacy);
  } catch {
    return false;
  }
}

function getNativeNfcModule(): NfcManagerModule | null {
  if (!hasNativeNfcModule()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-nfc-manager') as NfcManagerModule;
    if (!mod || !mod.default || typeof mod.default.isSupported !== 'function') {
      return null;
    }
    return mod;
  } catch {
    return null;
  }
}

async function ensureNfcStarted(mod: NfcManagerModule): Promise<void> {
  if (nfcStarted) return;
  await mod.default.start();
  nfcStarted = true;
}

async function checkNfcAvailability(): Promise<NfcAvailability> {
  const mod = getNativeNfcModule();
  if (!mod) {
    return { supported: false, enabled: false, reason: 'not_native' };
  }
  try {
    const supported = await mod.default.isSupported();
    if (!supported) {
      return { supported: false, enabled: false, reason: 'unsupported' };
    }
    await ensureNfcStarted(mod);
    if (Platform.OS === 'android' && typeof mod.default.isEnabled === 'function') {
      const enabled = await mod.default.isEnabled();
      if (!enabled) {
        return { supported: true, enabled: false, reason: 'disabled' };
      }
    }
    return { supported: true, enabled: true };
  } catch {
    return { supported: false, enabled: false, reason: 'not_native' };
  }
}

export async function openDeviceNfcSettings(): Promise<boolean> {
  const mod = getNativeNfcModule();
  if (!mod || Platform.OS !== 'android') return false;
  try {
    return await mod.default.goToNfcSetting();
  } catch {
    return false;
  }
}

let pendingNfcCleanup: Promise<void> = Promise.resolve();
let activeNfcScanToken = 0;
let isNfcRequestInFlight = false;

function cancelTechImmediately(mod: NfcManagerModule): Promise<void> {
  const cancelOptions = Platform.OS === 'android' ? { delayMsAndroid: 0 } : undefined;
  const task = pendingNfcCleanup
    .catch(() => {})
    .then(async () => {
      try {
        await mod.default.cancelTechnologyRequest(cancelOptions);
      } catch {
        // Safe cleanup
      }
    });
  pendingNfcCleanup = task;
  return task;
}

export async function cancelActiveNfcScan(): Promise<void> {
  activeNfcScanToken += 1;
  isNfcRequestInFlight = false;
  const mod = getNativeNfcModule();
  if (!mod) return;
  await cancelTechImmediately(mod);
}

export async function scanEmoneyCardOnce(): Promise<NfcScanOutcome> {
  const scanToken = ++activeNfcScanToken;

  // Ensure any prior Android Reader Mode teardown completes BEFORE registering a new session,
  // avoiding react-native-nfc-manager's default 1000ms delayed unregisterTagEvent() race.
  const preMod = getNativeNfcModule();
  if (preMod && isNfcRequestInFlight) {
    isNfcRequestInFlight = false;
    await cancelTechImmediately(preMod);
  } else {
    await pendingNfcCleanup.catch(() => {});
  }
  if (scanToken !== activeNfcScanToken) {
    return { status: 'cancelled' };
  }

  const availability = await checkNfcAvailability();
  if (scanToken !== activeNfcScanToken) {
    return { status: 'cancelled' };
  }
  if (!availability.supported) {
    return {
      status: 'unsupported',
      errorMessage:
        availability.reason === 'not_native'
          ? 'NFC scanning requires a native Android/iOS build with NFC enabled.'
          : 'This device does not support NFC card scanning.',
    };
  }
  if (!availability.enabled) {
    return {
      status: 'disabled',
      errorMessage: 'NFC is turned off on this device. Enable NFC in system settings to scan your card.',
    };
  }

  const mod = getNativeNfcModule()!;
  const NfcManager = mod.default;
  const { NfcTech } = mod;

  try {
    const requestOptions =
      Platform.OS === 'android'
        ? {
            alertMessage: 'Hold your e-money card steady against the back of your phone',
            isReaderModeEnabled: true,
            readerModeFlags: ANDROID_READER_MODE_FLAGS,
            readerModeDelay: 250,
          }
        : {
            alertMessage: 'Hold your e-money card steady against the back of your phone',
          };

    isNfcRequestInFlight = true;
    const connectedTech = await NfcManager.requestTechnology(NfcTech.IsoDep, requestOptions);
    if (!connectedTech) {
      return {
        status: 'unrecognized',
        debugLog: 'Connected tech: none (tag did not establish ISO-DEP session)',
        errorMessage:
          'Card detected, but it does not support ISO-DEP e-money reading. Supported: Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI, and JakCard.',
      };
    }

    if (Platform.OS === 'android' && typeof NfcManager.setTimeout === 'function') {
      await NfcManager.setTimeout(5000).catch(() => {});
    }

    const tag = await NfcManager.getTag({ readNdef: false }).catch(() => null);
    const uid = typeof tag?.id === 'string' ? tag.id.toUpperCase() : '';
    const techHeader = `Tech: ${String(connectedTech)}${
      Array.isArray(tag?.techTypes) && tag.techTypes.length > 0
        ? ` (${tag.techTypes.map((t) => String(t).split('.').pop()).join(', ')})`
        : ''
    }`;

    const channel: ApduChannel = {
      transceive: (cmd: number[]) => NfcManager.isoDepHandler.transceive(cmd),
    };

    const { card, debugLog } = await parseEmoneyCardChannel(channel, uid);
    const fullDebugLog = `${techHeader}\n${debugLog}`;
    if (!card) {
      return {
        status: 'unrecognized',
        uid,
        debugLog: fullDebugLog,
        errorMessage:
          'Card detected, but it is not a supported e-money card (or uses an encrypted chip). Supported: Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI, and JakCard.',
      };
    }

    return {
      status: 'ok',
      card: { ...card, debugLog: fullDebugLog },
      uid,
      debugLog: fullDebugLog,
    };
  } catch (err: any) {
    if (err instanceof NfcTransportError) {
      return {
        status: 'tag_lost',
        debugLog: err.debugLog,
        errorMessage:
          'Card moved away too quickly. Hold your card flat and steady for 1–2 seconds and try again.',
      };
    }
    const rawMsg = String(err?.message || err || '');
    const name = String(err?.constructor?.name || '');
    if (
      /cancel|cancelled|usercancel|session invalidated/i.test(rawMsg) ||
      name === 'UserCancel'
    ) {
      return { status: 'cancelled' };
    }
    if (/tag.*lost|connection.*lost|ioexception|transceive/i.test(rawMsg)) {
      return {
        status: 'tag_lost',
        errorMessage:
          'Card moved away too quickly. Hold your card flat and steady for 1–2 seconds and try again.',
      };
    }
    return {
      status: 'error',
      errorMessage: 'Could not read the card. Hold it flat against the NFC sensor and try again.',
    };
  } finally {
    if (scanToken === activeNfcScanToken) {
      isNfcRequestInFlight = false;
      await cancelTechImmediately(mod);
    }
  }
}
