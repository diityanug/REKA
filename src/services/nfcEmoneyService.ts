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

export interface NfcAvailability {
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

function readUint24LE(bytes: number[], offset: number): number {
  return (
    (bytes[offset] & 0xff) +
    ((bytes[offset + 1] & 0xff) << 8) +
    ((bytes[offset + 2] & 0xff) << 16)
  );
}

function formatWibDateTime(date: Date): string {
  if (!Number.isFinite(date.getTime())) return '';
  // Format in Asia/Jakarta (UTC+7) deterministically without Intl timezone edge cases
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const dd = String(wib.getUTCDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[wib.getUTCMonth()] || 'Jan';
  const yyyy = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${dd} ${mon} ${yyyy}, ${hh}:${mm}`;
}

function dedupeChipTxs(items: EmoneyChipTransaction[]): EmoneyChipTransaction[] {
  const seen = new Set<string>();
  const out: EmoneyChipTransaction[] = [];
  for (const item of items) {
    if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
    const key = `${item.date}_${item.amount}_${item.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= 6) break;
  }
  return out;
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

async function selectAid(channel: ApduChannel, aid: number[], logs: string[]): Promise<boolean> {
  const cmd = [0x00, 0xa4, 0x04, 0x00, aid.length, ...aid, 0x00];
  try {
    const resp = await channel.transceive(cmd);
    logs.push(`SEL ${bytesToHex(aid)} -> ${bytesToHex(resp)}`);
    return isIsoSuccess(resp);
  } catch (err: any) {
    logs.push(`SEL ${bytesToHex(aid)} ERR: ${err?.message || 'transceive failed'}`);
    return false;
  }
}

export function sanitizeEmoneyReadResult(card: EmoneyCardReadResult): EmoneyCardReadResult {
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
      debugLog: `${card.debugLog}\nBalance outside plausible limit: ${card.balance}`,
    };
  }
  return card;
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
    const respInfo = await channel.transceive([0x00, 0xb3, 0x00, 0x00, 0x3f]);
    logs.push(`Mandiri 00B3 -> ${bytesToHex(respInfo)}`);
    if (isIsoSuccess(respInfo) && payloadOf(respInfo).length >= 8) {
      cardNumber = extractValid16DigitCardNumber(bytesToHex(respInfo.slice(0, 8)));
    }
  } catch (err: any) {
    logs.push(`Mandiri 00B3 ERR: ${err?.message || 'err'}`);
  }

  // Primary balance: Record 1 SFI 4 (bytes 12..15 Big-Endian)
  try {
    const respRec = await channel.transceive([0x00, 0xb2, 0x01, 0x04, 0x00]);
    logs.push(`Mandiri Rec1 -> ${bytesToHex(respRec)}`);
    if (isIsoSuccess(respRec) && payloadOf(respRec).length >= 16) {
      balance = readUint32BE(respRec, 12);
    }
  } catch (err: any) {
    logs.push(`Mandiri Rec1 ERR: ${err?.message || 'err'}`);
  }

  // Fallback balance: 00 B5 00 00 0A (bytes 0..3 Little-Endian)
  if (balance === null) {
    try {
      const respDirect = await channel.transceive([0x00, 0xb5, 0x00, 0x00, 0x0a]);
      logs.push(`Mandiri 00B5 -> ${bytesToHex(respDirect)}`);
      if (isIsoSuccess(respDirect) && payloadOf(respDirect).length >= 4) {
        balance = readUint32LE(respDirect, 0);
      }
    } catch (err: any) {
      logs.push(`Mandiri 00B5 ERR: ${err?.message || 'err'}`);
    }
  }

  // Optional recent chip logs (read-only preview)
  const history: EmoneyChipTransaction[] = [];
  try {
    let rawHex = '';
    for (let i = 0; i < 8; i += 1) {
      const resp = await channel.transceive([0x00, 0xd1, i, 0x00, 0x00]);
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
        if (mm < 1 || mm > 12 || dd < 1 || dd > 31) continue;
        const utcMs = Date.UTC(yy, mm - 1, dd, hh - 7, min, ss);
        const typeInt = parseInt(rec.slice(28, 32), 10) || 0;
        const amtBytes = hexToBytes(rec.slice(32, 40));
        const amount = amtBytes.length === 4 ? readUint32LE(amtBytes, 0) : 0;
        const termBytes = hexToBytes(rec.slice(14, 28));
        const termAscii = termBytes
          .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ''))
          .join('')
          .trim();
        if (amount > 0) {
          history.push({
            date: formatWibDateTime(new Date(utcMs)),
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
    recentTransactions: dedupeChipTxs(history),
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
  const TAPCASH_AID = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];
  if (!(await selectAid(channel, TAPCASH_AID, logs))) return null;

  logs.push('Detected: BNI TapCash');
  let balance: number | null = null;
  let cardNumber = '';

  try {
    const resp = await channel.transceive([0x90, 0x32, 0x03, 0x00, 0x00]);
    logs.push(`TapCash Bal -> ${bytesToHex(resp)}`);
    if (isIsoSuccess(resp) && resp.length >= 5) {
      balance = readUint24BE(resp, 2);
      const data = payloadOf(resp);
      if (data.length >= 16) {
        cardNumber = extractValid16DigitCardNumber(bytesToHex(data.slice(8, 16)));
      }
    }
  } catch (err: any) {
    logs.push(`TapCash Bal ERR: ${err?.message || 'err'}`);
  }

  const history: EmoneyChipTransaction[] = [];
  try {
    const EPOCH_1995_WIB_UTC_MS = Date.UTC(1995, 0, 1, -7, 0, 0);
    for (let i = 1; i <= 6; i += 1) {
      const resp = await channel.transceive([0x90, 0x32, 0x01, 0x00, 0x01, i, 0x00]);
      if (!isIsoSuccess(resp) || resp.length < 18) break;
      const typeByte = resp[0] & 0xff;
      const amount = readUint24BE(resp, 1);
      const secs = readUint32BE(resp, 4);
      if (amount > 0) {
        history.push({
          date: formatWibDateTime(new Date(EPOCH_1995_WIB_UTC_MS + secs * 1000)),
          amount,
          type: typeByte === 0x03 || typeByte === 0x04 ? 'Top Up' : 'Payment',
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
    recentTransactions: dedupeChipTxs(history),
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
  try {
    const respSel = await channel.transceive([0x90, 0x5a, 0x00, 0x00, 0x03, 0x01, 0x00, 0x00, 0x00]);
    logs.push(`BRIZZI SEL -> ${bytesToHex(respSel)}`);
    if (!isDesfireSuccess(respSel) && !isIsoSuccess(respSel)) return null;

    const respBal = await channel.transceive([0x90, 0x6c, 0x00, 0x00, 0x01, 0x00, 0x00]);
    logs.push(`BRIZZI Bal -> ${bytesToHex(respBal)}`);
    if (!isDesfireSuccess(respBal) || payloadOf(respBal).length < 4) {
      return null;
    }

    const balance = readUint32LE(respBal, 0);
    let cardNumber = '';

    // Optional card number from DESFire file 0x00
    try {
      const respInfo = await channel.transceive([
        0x90, 0xbd, 0x00, 0x00, 0x07, 0x00, 0x00, 0x00, 0x00, 0x17, 0x00, 0x00, 0x00,
      ]);
      logs.push(`BRIZZI Info -> ${bytesToHex(respInfo)}`);
      if (isDesfireSuccess(respInfo) && payloadOf(respInfo).length >= 11) {
        cardNumber = extractValid16DigitCardNumber(bytesToHex(respInfo.slice(3, 11)));
      }
    } catch {
      // Optional metadata
    }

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
          if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 && amount > 0) {
            const utcMs = Date.UTC(yy, mm - 1, dd, hh - 7, min, ss);
            history.push({
              date: formatWibDateTime(new Date(utcMs)),
              amount,
              type: typeHex === 'EC' || typeHex === 'ED' ? 'Top Up' : 'Payment',
            });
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
      recentTransactions: dedupeChipTxs(history),
      debugLog: logs.join('\n'),
    };
  } catch (err: any) {
    logs.push(`BRIZZI ERR: ${err?.message || 'err'}`);
    return null;
  }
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

  try {
    if (await selectAid(channel, FLAZZ_GEN2_AID, logs)) {
      const respEf = await channel.transceive([0x00, 0xa4, 0x01, 0x00, 0x02, 0x02, 0x00]);
      logs.push(`Flazz EF0200 -> ${bytesToHex(respEf)}`);
      if (isIsoSuccess(respEf)) {
        const respInfo = await channel.transceive([0x00, 0xb0, 0x81, 0x00, 0x8e]);
        logs.push(`Flazz Info -> ${bytesToHex(respInfo)}`);
        if (isIsoSuccess(respInfo)) {
          const respBal = await channel.transceive([
            0x80, 0x32, 0x00, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00,
          ]);
          logs.push(`Flazz Bal -> ${bytesToHex(respBal)}`);
          const balanceKnown = respBal.length >= 5;
          const balance = balanceKnown ? readUint24BE(respBal, 1) : 0;
          const isGen2 = respInfo.length > 4 && (respInfo[3] & 0xff) === 0x00;
          const cardNumber = extractAscii16Digits(payloadOf(respInfo));

          const history: EmoneyChipTransaction[] = [];
          try {
            await channel.transceive([0x00, 0x00, 0x40, 0x0b, 0x00, 0x00, 0x04, 0x02, 0x00, 0x00]);
            const rawLogs: number[][] = [];
            for (const sfi of [0x84, 0x85]) {
              for (let i = 0; i < 6; i += 1) {
                const resp = await channel.transceive([0x00, 0xb0, sfi, (i * 15) & 0xff, 0x3c]);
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
              const locAscii = rec
                .slice(30, 38)
                .map((b) => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : ''))
                .join('')
                .trim();
              if (amount > 0 && timeSecs > 0) {
                history.push({
                  date: formatWibDateTime(new Date(timeSecs * 1000)),
                  amount,
                  type: typeInt === 1024 ? 'Payment' : 'Top Up',
                  location: locAscii.length >= 2 ? locAscii : undefined,
                });
              }
            }
          } catch (err: any) {
            logs.push(`Flazz Hist ERR: ${err?.message || 'err'}`);
          }

          return {
            issuer: 'flazz',
            cardName: isGen2 ? 'BCA Flazz Gen 2' : 'BCA Flazz Gen 1',
            skinId: 'bca_flazz_gen2',
            cardNumber,
            uid,
            balance,
            balanceKnown,
            recentTransactions: dedupeChipTxs(history),
            debugLog: logs.join('\n'),
          };
        }
      }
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
  } catch (err: any) {
    logs.push(`Flazz ERR: ${err?.message || 'err'}`);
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
  const JAKCARD_SELECT = [
    0x00, 0xa4, 0x04, 0x00, 0x0e,
    0x31, 0x54, 0x49, 0x43, 0x2e, 0x49, 0x43, 0x41, 0x53, 0x48, 0x30, 0x31, 0x01, 0x01,
    0x00,
  ];

  try {
    const respSel = await channel.transceive(JAKCARD_SELECT);
    logs.push(`JakCard SEL -> ${bytesToHex(respSel)}`);
    if (!isIsoSuccess(respSel)) return null;

    let balance: number | null = null;
    try {
      const respBal = await channel.transceive([0x90, 0x4c, 0x00, 0x00, 0x04]);
      logs.push(`JakCard Bal -> ${bytesToHex(respBal)}`);
      if (isIsoSuccess(respBal) && respBal.length >= 6) {
        balance = readUint32BE(respBal, 0);
      }
    } catch (err: any) {
      logs.push(`JakCard Bal ERR: ${err?.message || 'err'}`);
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
  } catch (err: any) {
    logs.push(`JakCard ERR: ${err?.message || 'err'}`);
    return null;
  }
}

/**
 * Probes an ISO-DEP APDU channel across supported Indonesian contactless e-money cards
 * strictly in read-only mode (no write/debit/credit commands are ever sent).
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

export async function checkNfcAvailability(): Promise<NfcAvailability> {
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

export async function cancelActiveNfcScan(): Promise<void> {
  const mod = getNativeNfcModule();
  if (!mod) return;
  try {
    await mod.default.cancelTechnologyRequest();
  } catch {
    // Safe cleanup
  }
}

export async function scanEmoneyCardOnce(): Promise<NfcScanOutcome> {
  const availability = await checkNfcAvailability();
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
    await NfcManager.requestTechnology(NfcTech.IsoDep, {
      alertMessage: 'Hold your e-money card steady against the back of your phone',
    });

    if (Platform.OS === 'android' && typeof NfcManager.setTimeout === 'function') {
      await NfcManager.setTimeout(5000).catch(() => {});
    }

    const tag = await NfcManager.getTag({ readNdef: false }).catch(() => null);
    const uid = typeof tag?.id === 'string' ? tag.id.toUpperCase() : '';

    const channel: ApduChannel = {
      transceive: (cmd: number[]) => NfcManager.isoDepHandler.transceive(cmd),
    };

    const { card, debugLog } = await parseEmoneyCardChannel(channel, uid);
    if (!card) {
      return {
        status: 'unrecognized',
        uid,
        debugLog,
        errorMessage:
          'Card detected, but it is not a supported e-money card (or uses an encrypted chip). Supported: Mandiri e-Money, BCA Flazz, BNI TapCash, BRI BRIZZI, and JakCard.',
      };
    }

    return {
      status: 'ok',
      card,
      uid,
      debugLog,
    };
  } catch (err: any) {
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
        errorMessage: 'Card moved away too quickly. Hold your card steady for 1–2 seconds and try again.',
      };
    }
    return {
      status: 'error',
      errorMessage: 'Could not read the card. Hold it flat against the NFC sensor and try again.',
    };
  } finally {
    await NfcManager.cancelTechnologyRequest().catch(() => {});
  }
}
