import { Platform } from 'react-native';
import { GoogleGenAI, Type } from '@google/genai';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import { AccountType, CurrencyType, Transaction, TransactionType, Wallet } from './database';
import { getTodayDateStr, getDateStrFromTimestamp } from '../utils/formatters';
import { toUserFriendlyErrorMessage } from '../utils/errorHandling';
import {
  CANDIDATE_MODELS,
  getGeminiScannerConfig,
  normalizeAiCurrency,
  parseSafeAmount,
  postToGeminiProxy,
  sanitizeAiCategory,
  sanitizeAiDateStr,
  sanitizeAiPaymentMethod,
  sleep,
  withTimeout,
} from './geminiProxyClient';

export interface ExtractedStatementTx {
  id: string;
  merchantName: string;
  transactionDate: string; // YYYY-MM-DD
  transactionTime: string; // HH:mm
  category: string;
  type: TransactionType;
  amount: number;
  paymentMethod: string;
  notes: string;
  cardIdentifier?: string;
  selected: boolean;
  isDuplicate?: boolean;
}

export interface ExtractedStatementData {
  bankName: string;
  accountNumber: string;
  accountType: AccountType;
  currency: CurrencyType;
  detectedForeignCurrency?: string;
  periodLabel: string;
  openingBalance?: number;
  closingBalance?: number;
  fileName?: string;
  transactions: ExtractedStatementTx[];
}

const STATEMENT_TIMEOUT_MS = 65000;
// 14 MB binary ≈ 19.57M Base64 chars, safely inside the Cloudflare Worker 20M Base64 / 22 MB payload limit
const MAX_STATEMENT_FILE_BYTES = 14 * 1024 * 1024;
const MAX_CSV_READ_BYTES = 180 * 1024; // ~180 KB bounded read for CSV/text (Worker caps at 120,000 chars)
const STATEMENT_TIMEOUT_MSG =
  'Statement analysis took too long. Please try a smaller file or fewer pages.';
const STATEMENT_CANCEL_MSG = 'Statement scanning was cancelled.';

const sanitizeErrorMessage = (err: unknown): string => {
  return toUserFriendlyErrorMessage(err, 'statement');
};

function normalizeDateStr(raw?: string): string {
  return sanitizeAiDateStr(raw);
}

function normalizeTimeStr(raw?: string, index: number = 0): string {
  if (raw && /^\d{2}:\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  // Space out fallback times slightly so statement order is preserved chronologically
  const baseMinutes = (9 * 60 + index) % (23 * 60 + 59);
  const hh = String(Math.floor(baseMinutes / 60)).padStart(2, '0');
  const mm = String(baseMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function normalizeAccountType(raw?: string): AccountType {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('credit')) return 'Credit Card';
  if (lower.includes('e-money') || lower.includes('emoney') || lower.includes('flazz') || lower.includes('brizzi') || lower.includes('tapcash')) {
    return 'E-Money';
  }
  if (
    lower.includes('wallet') ||
    lower.includes('gopay') ||
    lower.includes('ovo') ||
    lower.includes('dana') ||
    lower.includes('shopeepay') ||
    lower.includes('linkaja')
  ) {
    return 'E-Wallet';
  }
  return 'Bank';
}

const MAX_STATEMENT_TXS = 500;

export function normalizeStatementResult(
  parsed: any,
  fileName?: string
): ExtractedStatementData {
  const { currency, detectedForeignCurrency } = normalizeAiCurrency(parsed?.currency);
  const bankName = String(parsed?.bankName || 'Bank Account').trim().slice(0, 80) || 'Bank Account';
  const accountNumber = String(parsed?.accountNumber || '').replace(/\s+/g, '').trim().slice(0, 40);
  const accountType = normalizeAccountType(parsed?.accountType || bankName);
  const periodLabel = String(parsed?.periodLabel || '').trim().slice(0, 80);
  const rawTxs = Array.isArray(parsed?.transactions) ? parsed.transactions.slice(0, MAX_STATEMENT_TXS) : [];

  const transactions: ExtractedStatementTx[] = rawTxs
    .map((tx: any, idx: number) => {
      const amount = parseSafeAmount(tx?.amount, currency);
      const type: TransactionType = tx?.type === 'income' ? 'income' : 'expense';
      const merchantName =
        String(tx?.merchantName || 'Statement Transaction').trim().slice(0, 160) ||
        'Statement Transaction';
      const category = sanitizeAiCategory(tx?.category, type);
      const paymentMethod = sanitizeAiPaymentMethod(
        tx?.paymentMethod,
        accountType === 'Credit Card' ? 'Credit Card' : 'Bank Transfer'
      );
      const notes = String(tx?.notes || '').trim().slice(0, 500);
      const cardIdentifier = tx?.cardIdentifier
        ? String(tx.cardIdentifier).trim().slice(0, 40)
        : undefined;

      return {
        id: `stx_${Date.now()}_${idx}`,
        merchantName,
        transactionDate: normalizeDateStr(tx?.transactionDate),
        transactionTime: normalizeTimeStr(tx?.transactionTime, idx),
        category,
        type,
        amount,
        paymentMethod,
        notes,
        cardIdentifier,
        selected: true,
        isDuplicate: false,
      };
    })
    .filter((tx: ExtractedStatementTx) => tx.amount > 0);

  const hasNumericField = (v: unknown) =>
    v !== undefined && v !== null && String(v).trim() !== '';

  return {
    bankName,
    accountNumber,
    accountType,
    currency,
    ...(detectedForeignCurrency ? { detectedForeignCurrency } : {}),
    periodLabel,
    openingBalance: hasNumericField(parsed?.openingBalance)
      ? parseSafeAmount(parsed?.openingBalance, currency, true)
      : undefined,
    closingBalance: hasNumericField(parsed?.closingBalance)
      ? parseSafeAmount(parsed?.closingBalance, currency, true)
      : undefined,
    fileName,
    transactions,
  };
}

/**
 * Reads a local file, content:// URI (Android SAF), or cache URI into a base64 string
 * with multiple robust fallback layers to avoid "location isn't readable" errors.
 */
async function readFileAsBase64Robust(uri: string, filenameHint: string = 'statement.pdf'): Promise<string> {
  // Fast-path: if DocumentPicker already copied the file into cacheDirectory, read it directly without double-copying
  if (FileSystem.cacheDirectory && uri.startsWith(FileSystem.cacheDirectory)) {
    try {
      const direct = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (direct) return direct;
    } catch {
      // Fall through to copy/fallback strategies
    }
  }

  const safeFilename = filenameHint.replace(/[^a-zA-Z0-9._-]/g, '_') || 'statement.pdf';
  const cachePath = `${FileSystem.cacheDirectory}st_${Date.now()}_${safeFilename}`;

  // Strategy 1: Copy to app's own cacheDirectory first (solves Android content:// provider & scoped storage restrictions)
  try {
    await FileSystem.copyAsync({
      from: uri,
      to: cachePath,
    });
    const base64 = await FileSystem.readAsStringAsync(cachePath, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (base64) return base64;
  } catch {
    // Continue to next strategy
  } finally {
    FileSystem.deleteAsync(cachePath, { idempotent: true }).catch(() => {});
  }

  // Strategy 2: If Android content:// URI, use StorageAccessFramework
  if (Platform.OS === 'android' && uri.startsWith('content://')) {
    try {
      const base64 = await FileSystem.StorageAccessFramework.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (base64) return base64;
    } catch {
      // Continue to next strategy
    }
  }

  // Strategy 3: Direct FileSystem.readAsStringAsync
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    if (base64) return base64;
  } catch {
    // Continue to next strategy
  }

  // Strategy 4: Native fetch + Blob + FileReader (Standard React Native networking/content resolver)
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result;
        if (typeof result === 'string') {
          const base64Data = result.includes(',') ? result.split(',')[1] : result;
          resolve(base64Data);
        } else {
          reject(new Error('FileReader returned non-string result.'));
        }
      };
      reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
    if (base64) return base64;
  } catch {
    // Continue to error throw
  }

  throw new Error(`File "${filenameHint}" could not be read. Please save the file to local device storage and try again.`);
}

/**
 * Reads a bounded prefix of a text/CSV file with multiple robust fallback layers
 * so multi-megabyte CSVs never exhaust the JS heap.
 */
async function readFileAsTextRobust(uri: string, filenameHint: string = 'statement.csv'): Promise<string> {
  const readBoundedUtf8 = (targetUri: string) =>
    FileSystem.readAsStringAsync(targetUri, {
      encoding: FileSystem.EncodingType.UTF8,
      position: 0,
      length: MAX_CSV_READ_BYTES,
    });

  // Fast-path: read directly when already inside cacheDirectory
  if (FileSystem.cacheDirectory && uri.startsWith(FileSystem.cacheDirectory)) {
    try {
      const direct = await readBoundedUtf8(uri);
      if (direct) return direct;
    } catch {
      // Fall through to copy/fallback strategies
    }
  }

  const safeFilename = filenameHint.replace(/[^a-zA-Z0-9._-]/g, '_') || 'statement.csv';
  const cachePath = `${FileSystem.cacheDirectory}st_${Date.now()}_${safeFilename}`;

  try {
    await FileSystem.copyAsync({
      from: uri,
      to: cachePath,
    });
    const text = await readBoundedUtf8(cachePath);
    if (text) return text;
  } catch {} finally {
    FileSystem.deleteAsync(cachePath, { idempotent: true }).catch(() => {});
  }

  if (Platform.OS === 'android' && uri.startsWith('content://')) {
    try {
      const text = await FileSystem.StorageAccessFramework.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (text) return text.slice(0, MAX_CSV_READ_BYTES);
    } catch {}
  }

  try {
    const text = await readBoundedUtf8(uri);
    if (text) return text;
  } catch {}

  try {
    const response = await fetch(uri);
    const fullText = await response.text();
    return fullText.slice(0, MAX_CSV_READ_BYTES);
  } catch {}

  throw new Error(`Failed to read content from file "${filenameHint}".`);
}

/**
 * Pick an e-Statement file (PDF, image screenshot, or CSV) from the device.
 */
export async function pickStatementFile(): Promise<{
  cancelled: boolean;
  base64?: string;
  textContent?: string;
  mimeType?: string;
  fileName?: string;
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/pdf',
      'image/*',
      'text/csv',
      'text/comma-separated-values',
      'text/plain',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { cancelled: true };
  }

  const asset = result.assets[0];
  try {
    let fileSize = typeof asset.size === 'number' ? asset.size : undefined;
    if (fileSize === undefined) {
      try {
        const info = await FileSystem.getInfoAsync(asset.uri);
        if (info.exists && typeof info.size === 'number') {
          fileSize = info.size;
        }
      } catch {
        // Some content:// URIs do not report size via getInfoAsync
      }
    }
    if (typeof fileSize === 'number' && fileSize > MAX_STATEMENT_FILE_BYTES) {
      throw new Error(
        'The selected statement file is too large (max 14 MB). Please choose a smaller file or fewer pages.'
      );
    }

    const nameLower = (asset.name || '').toLowerCase();
    let mimeType = asset.mimeType || 'application/pdf';

    if (nameLower.endsWith('.pdf')) {
      mimeType = 'application/pdf';
    } else if (nameLower.endsWith('.csv') || mimeType.includes('csv') || mimeType.startsWith('text/')) {
      const textContent = await readFileAsTextRobust(asset.uri, asset.name);
      return {
        cancelled: false,
        textContent,
        mimeType: 'text/csv',
        fileName: asset.name,
      };
    } else if (nameLower.endsWith('.png')) {
      mimeType = 'image/png';
    } else if (nameLower.endsWith('.webp')) {
      mimeType = 'image/webp';
    } else if (nameLower.endsWith('.jpg') || nameLower.endsWith('.jpeg')) {
      mimeType = 'image/jpeg';
    }

    const base64 = await readFileAsBase64Robust(asset.uri, asset.name);
    if (base64.length > 20_000_000) {
      throw new Error(
        'The selected statement file is too large (max 14 MB). Please choose a smaller file or fewer pages.'
      );
    }

    return {
      cancelled: false,
      base64,
      mimeType,
      fileName: asset.name,
    };
  } finally {
    if (
      FileSystem.cacheDirectory &&
      typeof asset.uri === 'string' &&
      asset.uri.startsWith(FileSystem.cacheDirectory)
    ) {
      FileSystem.deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
    }
  }
}

/**
 * Extract structured bank/e-wallet statement header and all transaction rows using Gemini AI.
 */
export async function extractStatementFromFile(
  input: {
    base64?: string;
    textContent?: string;
    mimeType: string;
    fileName?: string;
  },
  _existingWalletNames: string[] = [],
  signal?: AbortSignal
): Promise<ExtractedStatementData> {
  const { proxyUrl, apiKey } = getGeminiScannerConfig();
  const safeFileName = input.fileName
    ? String(input.fileName).replace(/[\r\n]/g, ' ').slice(0, 120)
    : undefined;

  if (!apiKey && !proxyUrl) {
    throw new Error(
      'AI statement scanner is not configured in this build. Please check your Gemini API configuration.'
    );
  }

  // Prefer server-side proxy so the Gemini API key is never shipped in shared/production builds
  if (proxyUrl) {
    const data = await postToGeminiProxy<Partial<ExtractedStatementData>>(
      {
        action: 'statement',
        base64: input.base64,
        textContent: input.textContent ? input.textContent.slice(0, 120000) : undefined,
        mimeType: input.mimeType,
        fileName: safeFileName,
      },
      STATEMENT_TIMEOUT_MS,
      signal,
      {
        serviceName: 'Statement scanner',
        timeoutMessage: STATEMENT_TIMEOUT_MSG,
        cancelMessage: STATEMENT_CANCEL_MSG,
      }
    );
    return normalizeStatementResult(data, safeFileName);
  }

  if (!apiKey) {
    throw new Error('Gemini API key is required to analyze e-Statement files.');
  }

  const ai = new GoogleGenAI({ apiKey });

  // Never send the user's private local account names to external AI prompts;
  // local matching happens offline in `matchWalletForStatement`.
  const todayStr = getTodayDateStr();
  const prompt = `
Carefully read this bank, credit card, or e-wallet e-Statement / mutation history (mutasi rekening).
Today's local date is ${todayStr}. Extract the account header and EVERY individual transaction row into strict JSON.

Rules:
1. "bankName": Clean official short name of the bank, card issuer, or e-wallet (e.g. "SeaBank", "BCA", "Mandiri", "BNI", "BRI", "Bank Jago", "Blu", "Jenius", "BSI", "CIMB", "GoPay", "ShopeePay", "OVO", "DANA").
2. "accountNumber": Account number or last 4 digits shown on the statement (or "" if not visible).
3. "accountType": One of "Bank", "E-Wallet", "Credit Card", or "E-Money".
4. "currency": 3-letter ISO currency code shown on the statement (usually "IDR" or "USD"; return the printed ISO code like "SGD" or "EUR" if another currency).
5. "periodLabel": Statement period if shown (e.g. "Oct 2026" or "01 Oct - 31 Oct 2026"), or "".
6. "openingBalance": Opening/starting balance number if shown (keep negative sign for overdrafts), otherwise 0.
7. "closingBalance": Ending/closing balance number if shown (keep negative sign for overdrafts), otherwise 0.
8. "transactions": Array of ALL transactions listed in the statement (skip "Saldo Awal" / "Opening Balance" summary rows that are not actual transactions):
   - "merchantName": Clean, human-readable merchant, recipient, sender, or transaction title. Strip noisy bank codes like "TRSF E-BANKING DB 1204/FTSCY/WS95031" or "QRIS 001928" and keep the meaningful name (e.g. "Tokopedia", "Indomaret", "Transfer ke Budi", "Bunga Tabungan SeaBank", "Pajak Bunga", "ShopeePay Top Up").
   - "transactionDate": Date of the transaction in YYYY-MM-DD format. If only DD/MM is shown, infer the year from the statement period (or relative to ${todayStr} so dates are not mistakenly placed in the future).
   - "transactionTime": Time in HH:mm (24h) if visible on the row, otherwise "".
   - "type":
     * For Bank / E-Wallet statements: Debit (DB / uang keluar / minus / payment / transfer out / tax / fee) = "expense"; Credit (CR / uang masuk / plus / deposit / transfer in / interest / cashback / salary) = "income".
     * For Credit Card billing statements: Purchases / charges / fees = "expense"; Refunds / cashback = "income".
   - "amount": Positive numeric amount of the transaction (pure number, no currency symbols or thousand separators).
   - "category": Pick the single most accurate category from:
     * Expense categories: "Food & Dining", "Coffee & Snacks", "Transport", "Vehicle & Fuel", "Shopping", "Housing & KPR", "Bills & Utilities", "Subscriptions", "Health & Medical", "Fitness & Gym", "Personal", "Family", "Charity & Gifts", "Entertainment", "Travel", "Education", "Insurance & Tax", "Others"
     * Income categories: "Salary", "Freelance / Business", "Bonus", "Investments", "Interest", "Allowance", "Gift", "Others"
   - "paymentMethod": e.g. "Bank Transfer", "Virtual Account", "QRIS", "Debit Card", "Credit Card", "E-Wallet", "Cash", or "E-Money".
   - "notes": Keep the original bank description / reference code here for reference.
`;

  const userParts: any[] = [{ text: prompt }];
  if (input.textContent) {
    userParts.push({
      text: `CSV / Text Statement Content (${input.fileName || 'statement.csv'}):\n${input.textContent.slice(0, 120000)}`,
    });
  } else if (input.base64) {
    userParts.push({
      inlineData: {
        data: input.base64,
        mimeType: input.mimeType,
      },
    });
  } else {
    throw new Error('No readable content found in the selected statement file.');
  }

  let response: any = null;
  let lastError: any = null;

  for (const model of CANDIDATE_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await withTimeout(
          ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: userParts,
              },
            ],
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  bankName: { type: Type.STRING },
                  accountNumber: { type: Type.STRING },
                  accountType: {
                    type: Type.STRING,
                    enum: ['Bank', 'E-Wallet', 'Credit Card', 'E-Money'],
                  },
                  currency: { type: Type.STRING },
                  periodLabel: { type: Type.STRING },
                  openingBalance: { type: Type.NUMBER },
                  closingBalance: { type: Type.NUMBER },
                  transactions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        merchantName: { type: Type.STRING },
                        transactionDate: { type: Type.STRING },
                        transactionTime: { type: Type.STRING },
                        type: { type: Type.STRING, enum: ['expense', 'income'] },
                        amount: { type: Type.NUMBER },
                        category: { type: Type.STRING },
                        paymentMethod: { type: Type.STRING },
                        notes: { type: Type.STRING },
                        cardIdentifier: { type: Type.STRING },
                      },
                      required: [
                        'merchantName',
                        'transactionDate',
                        'type',
                        'amount',
                        'category',
                      ],
                    },
                  },
                },
                required: ['bankName', 'currency', 'transactions'],
              },
            },
          }),
          STATEMENT_TIMEOUT_MS,
          signal,
          STATEMENT_TIMEOUT_MSG,
          STATEMENT_CANCEL_MSG
        );

        if (response && response.text) {
          break;
        }
      } catch (err: any) {
        lastError = err;
        if (signal?.aborted) break;
        const errMsg = (err?.message || '').toLowerCase();
        const isTemporary =
          errMsg.includes('demand') ||
          errMsg.includes('overload') ||
          errMsg.includes('503') ||
          errMsg.includes('429') ||
          errMsg.includes('quota') ||
          errMsg.includes('resource exhausted') ||
          errMsg.includes('unavailable');

        if (isTemporary && attempt === 0 && !errMsg.includes('too long')) {
          await sleep(900);
        } else {
          break;
        }
      }
    }

    if ((response && response.text) || signal?.aborted) {
      break;
    }
  }

  if (signal?.aborted) {
    throw new Error('Statement scanning was cancelled.');
  }

  if (!response || !response.text) {
    const rawMsg =
      lastError?.message ||
      'Could not read the e-Statement file right now. Please make sure the PDF is not password-protected and try again.';
    throw new Error(sanitizeErrorMessage(rawMsg));
  }

  const cleanedText = response.text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    const parsed = JSON.parse(cleanedText);
    return normalizeStatementResult(parsed, input.fileName);
  } catch {
    throw new Error(
      'Failed to parse statement transactions. If the PDF is password-protected, please unlock it first.'
    );
  }
}

const BANK_ALIASES: Record<string, string[]> = {
  seabank: ['seabank', 'sea bank', 'bank seabank'],
  neobank: ['neobank', 'neo bank', 'bnc', 'bank neo commerce', 'neo commerce'],
  bca: ['bca', 'bank central asia', 'mybca', 'klikbca', 'tahapan'],
  mandiri: ['mandiri', 'livin', 'bank mandiri'],
  bni: ['bni', 'bank negara indonesia', 'wondr'],
  bri: ['bri', 'bank rakyat indonesia', 'brimo', 'britama', 'simpedes'],
  jago: ['jago', 'bank jago'],
  blu: ['blu', 'bca digital'],
  krom: ['krom', 'krom bank'],
  jenius: ['jenius', 'btpn', 'smbc'],
  superbank: ['superbank', 'super bank'],
  saqu: ['bank saqu', 'saqu'],
  allo: ['allo bank', 'allobank', 'allo'],
  hibank: ['hibank', 'hi bank'],
  linebank: ['line bank', 'linebank', 'hana bank'],
  aladin: ['bank aladin', 'aladin'],
  bsi: ['bsi', 'bank syariah indonesia', 'byond'],
  cimb: ['cimb', 'cimb niaga', 'octo'],
  permata: ['permata', 'permatabank', 'permatame'],
  danamon: ['danamon', 'd-bank'],
  ocbc: ['ocbc', 'nyala'],
  btn: ['btn', 'bank btn', 'tabungan negara'],
  maybank: ['maybank', 'm2u'],
  mega: ['bank mega', 'm-smile'],
  uob: ['uob', 'tmrw'],
  dbs: ['dbs', 'digibank'],
  gopay: ['gopay', 'go-pay'],
  ovo: ['ovo'],
  shopeepay: ['shopeepay', 'shopee pay', 'spay'],
  dana: ['dana'],
  linkaja: ['linkaja', 'link aja'],
  astrapay: ['astrapay', 'astra pay'],
  isaku: ['isaku', 'i.saku'],
  motionpay: ['motionpay', 'motion pay'],
};

function cleanToken(str: string): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Automatically match the extracted statement's bankName and/or accountNumber
 * against the user's existing Wallets list.
 */
export function matchWalletForStatement(
  statement: Pick<ExtractedStatementData, 'bankName' | 'accountNumber' | 'currency'>,
  wallets: Wallet[],
  preferredWalletId?: string
): { matchedWallet: Wallet | null; isAutoMatched: boolean } {
  const currencyWallets = wallets.filter((w) => w.currency === statement.currency);
  if (currencyWallets.length === 0) {
    return { matchedWallet: null, isAutoMatched: false };
  }

  // 0. If user initiated import directly inside a specific Account Detail modal and currency matches
  if (preferredWalletId) {
    const preferred = currencyWallets.find((w) => w.id === preferredWalletId);
    if (preferred) {
      return { matchedWallet: preferred, isAutoMatched: true };
    }
  }

  // 1. Match by last 4 digits of account number if present on both statement and wallet
  const stmtDigits = (statement.accountNumber || '').replace(/\D/g, '');
  if (stmtDigits.length >= 4) {
    const last4 = stmtDigits.slice(-4);
    const byAccNum = currencyWallets.find((w) => {
      const wDigits = (w.accountNumber || '').replace(/\D/g, '');
      return wDigits.length >= 4 && wDigits.endsWith(last4);
    });
    if (byAccNum) {
      return { matchedWallet: byAccNum, isAutoMatched: true };
    }
  }

  // 2. Match by exact or substring bank name / alias
  const rawBankLower = (statement.bankName || '').toLowerCase().trim();
  const cleanBank = cleanToken(rawBankLower);

  if (cleanBank) {
    // Direct name match (e.g., statement "SeaBank" <-> wallet "SeaBank" or "SeaBank Tabungan")
    const directMatch = currencyWallets.find((w) => {
      const wClean = cleanToken(w.name);
      return (
        wClean.length >= 2 &&
        (wClean.includes(cleanBank) || cleanBank.includes(wClean))
      );
    });
    if (directMatch) {
      return { matchedWallet: directMatch, isAutoMatched: true };
    }

    // Alias group match
    for (const aliases of Object.values(BANK_ALIASES)) {
      const statementMatchesGroup = aliases.some(
        (alias) => rawBankLower.includes(alias) || cleanBank.includes(cleanToken(alias))
      );
      if (statementMatchesGroup) {
        const walletInGroup = currencyWallets.find((w) => {
          const wLower = w.name.toLowerCase();
          const wClean = cleanToken(w.name);
          return aliases.some(
            (alias) => wLower.includes(alias) || wClean.includes(cleanToken(alias))
          );
        });
        if (walletInGroup) {
          return { matchedWallet: walletInGroup, isAutoMatched: true };
        }
      }
    }
  }

  // 3. Fallback: pick first wallet of the same currency (not auto-matched by bank name)
  return { matchedWallet: currencyWallets[0], isAutoMatched: false };
}

/**
 * Mark statement transactions that already exist in the selected wallet
 * (same type, exact same amount, and date within ±1 day) so they are unchecked by default.
 */
export function markDuplicateStatementTransactions(
  statementTxs: ExtractedStatementTx[],
  existingTransactions: Transaction[],
  walletId: string
): ExtractedStatementTx[] {
  if (!walletId) return statementTxs;
  const walletTxs = existingTransactions.filter((t) => t.walletId === walletId);
  if (walletTxs.length === 0) {
    return statementTxs.map((stx) => ({
      ...stx,
      isDuplicate: false,
      selected: true,
    }));
  }

  // Track which existing transactions have already been paired so 2 identical coffees on the same day aren't both collapsed to 1 existing row
  const usedExistingIds = new Set<string>();

  return statementTxs.map((stx) => {
    const stxTime = new Date(`${stx.transactionDate}T12:00:00`).getTime();
    const match = walletTxs.find((existing) => {
      if (usedExistingIds.has(existing.id)) return false;
      if (existing.type !== stx.type) return false;
      if (Math.abs(existing.amount - stx.amount) > 0.01) return false;
      const existingDateStr = getDateStrFromTimestamp(existing.timestamp);
      if (existingDateStr === stx.transactionDate) return true;
      const existingTime = new Date(`${existingDateStr}T12:00:00`).getTime();
      if (!Number.isFinite(stxTime) || !Number.isFinite(existingTime)) return false;
      const diffDays = Math.abs(stxTime - existingTime) / (1000 * 60 * 60 * 24);
      return diffDays <= 1.05;
    });

    if (match) {
      usedExistingIds.add(match.id);
      return {
        ...stx,
        isDuplicate: true,
        selected: false,
      };
    }

    return {
      ...stx,
      isDuplicate: false,
      selected: true,
    };
  });
}

/**
 * Converts a USD bank e-statement into IDR when the user only holds IDR accounts,
 * preserving the original USD amount and applied rate on each transaction's notes.
 */
export function convertScannedStatementToIdr(
  data: ExtractedStatementData,
  usdToIdrRate: number
): ExtractedStatementData {
  if (data.currency !== 'USD') return data;
  const safeRate = Number.isFinite(usdToIdrRate) && usdToIdrRate > 0 ? usdToIdrRate : 16000;
  const toIdr = (v: number) => Math.round(Math.max(0, v) * safeRate);
  const rateStr = `Rp ${Math.round(safeRate).toLocaleString('id-ID')}`;

  return {
    ...data,
    currency: 'IDR',
    openingBalance:
      typeof data.openingBalance === 'number' && Number.isFinite(data.openingBalance)
        ? Math.round(data.openingBalance * safeRate)
        : data.openingBalance,
    closingBalance:
      typeof data.closingBalance === 'number' && Number.isFinite(data.closingBalance)
        ? Math.round(data.closingBalance * safeRate)
        : data.closingBalance,
    transactions: data.transactions.map((tx) => {
      const origUsdStr = `$${tx.amount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      const fxNote = `Converted from ${origUsdStr} (1 USD = ${rateStr})`;
      return {
        ...tx,
        amount: toIdr(tx.amount),
        notes: [tx.notes?.trim(), fxNote].filter(Boolean).join(' • ').slice(0, 300),
      };
    }),
  };
}
