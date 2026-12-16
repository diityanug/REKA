/**
 * REKA Gemini Proxy — Cloudflare Workers
 *
 * Keeps `GEMINI_API_KEY` strictly on the server so APK/IPA builds never contain API secrets.
 * Designed with zero-logging of user financial payloads, strict payload/MIME allowlists,
 * locked prompts/schemas, per-IP rate limiting, and an optional CBT access token gate.
 */

const DEFAULT_CANDIDATE_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
];

const MAX_REQUEST_BYTES = 22_000_000;
const MAX_RECEIPT_BASE64_CHARS = 9_000_000;
const MAX_STATEMENT_BASE64_CHARS = 20_000_000;
const MAX_STATEMENT_TEXT_CHARS = 120_000;

const RECEIPT_ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const STATEMENT_ALLOWED_MIMES = new Set([
  'application/pdf',
  'text/csv',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

const RECEIPT_PROMPT = `
Carefully inspect this image of a receipt, cash slip, or digital payment proof (mobile banking, payment confirmation, or transfer receipt).
Read and extract the key transaction nominal and details into strict JSON:

Rules:
1. "totalAmount": The exact final total amount / nominal paid or received (pure number, no commas or currency symbols). Prioritize grand total / amount paid.
2. "merchantName": Official name of the store, merchant, or transfer recipient/sender.
3. "transactionDate": Date in YYYY-MM-DD format (or ISO-8601 if timestamp is visible).
4. "category": Choose one most accurate category from:
   - Expense categories (use when "type" is "expense"): "Food & Dining", "Coffee & Snacks", "Transport", "Vehicle & Fuel", "Shopping", "Housing & KPR", "Bills & Utilities", "Subscriptions", "Health & Medical", "Fitness & Gym", "Personal", "Family", "Charity & Gifts", "Entertainment", "Travel", "Education", "Insurance & Tax", "Others".
   - Income categories (use when "type" is "income"): "Salary", "Freelance / Business", "Bonus", "Investments", "Interest", "Allowance", "Gift", "Others".
5. "type": "expense" for purchases/transfers sent, or "income" for incoming funds/deposits.
6. "currency": 3-letter ISO currency code printed on the receipt (usually "IDR" for Rupiah/Rp or "USD" for US Dollar/$; return the printed ISO code like "SGD" or "EUR" if it is another currency).
7. "paymentMethod": Choose strictly one of: "QRIS", "Bank Transfer", "Virtual Account", "Debit Card", "Credit Card", "E-Wallet", "Cash", or "E-Money". Never return bare "Transfer" (use "Bank Transfer").
8. "items": Extract ALL purchased products, services, or line items shown on the receipt as an array of objects:
   - "name": Clean item description / product name
   - "quantity": Number of units purchased (number, default 1)
   - "unitPrice": Price per single unit (pure number)
   - "totalPrice": Total line price (pure number)
   If no individual products or line items exist on the receipt (such as on a single-nominal QRIS payment proof, bank transfer screenshot, or parking slip), return an empty array [].
9. "taxAmount": Total tax / PPN amount if listed (number), otherwise 0.
10. "discountAmount": Total discount / promo amount if listed (number), otherwise 0.
`;

const RECEIPT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    merchantName: { type: 'STRING' },
    transactionDate: { type: 'STRING' },
    category: { type: 'STRING' },
    type: { type: 'STRING', enum: ['expense', 'income'] },
    totalAmount: { type: 'NUMBER' },
    currency: { type: 'STRING' },
    paymentMethod: { type: 'STRING' },
    taxAmount: { type: 'NUMBER' },
    discountAmount: { type: 'NUMBER' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          quantity: { type: 'NUMBER' },
          unitPrice: { type: 'NUMBER' },
          totalPrice: { type: 'NUMBER' },
        },
        required: ['name', 'totalPrice'],
      },
    },
  },
  required: [
    'merchantName',
    'transactionDate',
    'category',
    'type',
    'totalAmount',
    'currency',
    'items',
  ],
};

const STATEMENT_PROMPT = `
Carefully read this bank, credit card, or e-wallet e-Statement / mutation history (mutasi rekening).
Extract the account header and EVERY individual transaction row into strict JSON.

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
   - "transactionDate": Date of the transaction in YYYY-MM-DD format. If only DD/MM is shown, infer the year from the statement period or current year.
   - "transactionTime": Time in HH:mm (24h) if visible on the row, otherwise "".
   - "type":
     * For Bank / E-Wallet statements: Debit (DB / uang keluar / minus / payment / transfer out / tax / fee) = "expense"; Credit (CR / uang masuk / plus / deposit / transfer in / interest / cashback / salary) = "income".
     * For Credit Card billing statements: Purchases / charges / fees = "expense"; Refunds / cashback = "income".
   - "amount": Positive numeric amount of the transaction (pure number, no currency symbols or thousand separators).
   - "category": Pick the single most accurate category from:
     * Expense categories: "Food & Dining", "Coffee & Snacks", "Transport", "Vehicle & Fuel", "Shopping", "Housing & KPR", "Bills & Utilities", "Subscriptions", "Health & Medical", "Fitness & Gym", "Personal", "Family", "Charity & Gifts", "Entertainment", "Travel", "Education", "Insurance & Tax", "Others"
     * Income categories: "Salary", "Freelance / Business", "Bonus", "Investments", "Interest", "Allowance", "Gift", "Others"
   - "paymentMethod": Choose strictly one of: "Bank Transfer", "Virtual Account", "QRIS", "Debit Card", "Credit Card", "E-Wallet", "Cash", or "E-Money". Never return bare "Transfer" (use "Bank Transfer").
   - "notes": Keep the original bank description / reference code here for reference.
`;

const STATEMENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    bankName: { type: 'STRING' },
    accountNumber: { type: 'STRING' },
    accountType: {
      type: 'STRING',
      enum: ['Bank', 'E-Wallet', 'Credit Card', 'E-Money'],
    },
    currency: { type: 'STRING' },
    periodLabel: { type: 'STRING' },
    openingBalance: { type: 'NUMBER' },
    closingBalance: { type: 'NUMBER' },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          merchantName: { type: 'STRING' },
          transactionDate: { type: 'STRING' },
          transactionTime: { type: 'STRING' },
          type: { type: 'STRING', enum: ['expense', 'income'] },
          amount: { type: 'NUMBER' },
          category: { type: 'STRING' },
          paymentMethod: { type: 'STRING' },
          notes: { type: 'STRING' },
          cardIdentifier: { type: 'STRING' },
        },
        required: ['merchantName', 'transactionDate', 'type', 'amount', 'category'],
      },
    },
  },
  required: ['bankName', 'currency', 'transactions'],
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function sanitizeFileName(raw) {
  if (typeof raw !== 'string') return 'statement';
  let clean = '';
  for (let i = 0; i < raw.length && clean.length < 120; i++) {
    const code = raw.charCodeAt(i);
    clean += code < 32 ? ' ' : raw[i];
  }
  return clean.trim() || 'statement';
}

function normalizeMimeType(raw) {
  const mime = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

/**
 * Constant-CPU-time prefix/suffix base64 plausibility check so multi-MB payloads
 * do not burn Worker CPU budget on full-string regex passes.
 */
function isPlausibleBase64(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < 32) return false;
  const head = trimmed.slice(0, 256);
  const tail = trimmed.slice(-64);
  const chunkPattern = /^[A-Za-z0-9+/\r\n=]+$/;
  return chunkPattern.test(head) && chunkPattern.test(tail);
}

/**
 * Decodes only the leading 16 bytes of a Base64 payload in O(1) time to verify file magic bytes
 * against the declared MIME type before forwarding to Gemini.
 */
function decodeBase64PrefixBytes(base64Str, maxBytes = 16) {
  try {
    const cleanHead = base64Str.replace(/\s+/g, '').slice(0, Math.ceil((maxBytes * 4) / 3) + 8);
    const usableLen = Math.floor(cleanHead.length / 4) * 4;
    if (usableLen < 8) return null;
    const bin = atob(cleanHead.slice(0, usableLen));
    const bytes = new Uint8Array(Math.min(bin.length, maxBytes));
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function isValidTextBytes(bytes) {
  if (!bytes || bytes.length === 0) return false;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    // Reject NUL and non-whitespace ASCII control bytes (binary headers like PNG/PDF/PE/ELF)
    if (b === 0x00 || (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d)) {
      return false;
    }
  }
  try {
    // Allow trailing multi-byte UTF-8 sequence cut off cleanly on prefix slices by trimming <= 3 continuation bytes
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    // If prefix slice cut a multi-byte UTF-8 character at the boundary, strip up to 3 trailing continuation bytes
    for (let trim = 1; trim <= 3 && bytes.length - trim >= 4; trim++) {
      const last = bytes[bytes.length - trim];
      if ((last & 0xc0) === 0x80 || (last & 0xc0) === 0xc0) {
        try {
          new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, bytes.length - trim));
          return true;
        } catch {
          // continue trimming boundary bytes
        }
      }
    }
    return false;
  }
}

function decodeBase64Utf8Text(base64Str) {
  const clean = base64Str.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    const code = bin.charCodeAt(i);
    if (code === 0x00 || (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
      throw new Error('Invalid binary byte in text statement.');
    }
    bytes[i] = code;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function matchesDeclaredMime(base64Str, mimeType) {
  if (mimeType === 'text/csv' || mimeType === 'text/plain') {
    const textPrefixBytes = decodeBase64PrefixBytes(base64Str, 512);
    return isValidTextBytes(textPrefixBytes);
  }
  const bytes = decodeBase64PrefixBytes(base64Str, 16);
  if (!bytes || bytes.length < 8) return false;

  if (mimeType === 'application/pdf') {
    // %PDF-
    return (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  if (mimeType === 'image/jpeg') {
    // JPEG SOI + marker
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    // PNG signature
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    // RIFF....WEBP
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    // ISO BMFF box header ('ftyp' at byte offset 4)
    return (
      bytes.length >= 12 &&
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    );
  }
  return true;
}

/**
 * Compares two secrets via SHA-256 digests + constant-time byte XOR so
 * string lengths and prefixes are never leaked through timing side channels.
 */
async function timingSafeTokenEqual(expected, provided) {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
    crypto.subtle.digest('SHA-256', encoder.encode(provided)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function enforceRateLimit(request, env) {
  if (!env.SCAN_RATE_LIMITER || typeof env.SCAN_RATE_LIMITER.limit !== 'function') {
    return null;
  }
  const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown';
  const { success } = await env.SCAN_RATE_LIMITER.limit({ key: `ip:${clientIp}` });
  if (!success) {
    return jsonResponse(
      { error: 'Too many scan requests. Please wait a minute and try again.' },
      429,
      { 'Retry-After': '60' }
    );
  }
  return null;
}

async function verifyProxyToken(request, env) {
  const expectedToken = typeof env.PROXY_ACCESS_TOKEN === 'string'
    ? env.PROXY_ACCESS_TOKEN.trim()
    : '';
  const requireAuth = String(env.REQUIRE_PROXY_AUTH || '').toLowerCase() === 'true';
  if (!expectedToken) {
    if (requireAuth) {
      return jsonResponse({ error: 'Proxy authentication is not configured.' }, 503);
    }
    return null;
  }
  const providedToken = (request.headers.get('X-REKA-Proxy-Token') || '').trim();
  if (!providedToken || !(await timingSafeTokenEqual(expectedToken, providedToken))) {
    return jsonResponse({ error: 'Unauthorized proxy access.' }, 401);
  }
  return null;
}

async function readTextWithByteLimit(request, maxBytes) {
  if (!request.body || typeof request.body.getReader !== 'function') {
    const fallbackText = await request.text();
    const byteLen = new TextEncoder().encode(fallbackText).byteLength;
    if (byteLen > maxBytes) {
      return { tooLarge: true };
    }
    return { text: fallbackText };
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let totalBytes = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { text };
  } finally {
    reader.releaseLock();
  }
}

async function readJsonBody(request) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return { errorResponse: jsonResponse({ error: 'Content-Type must be application/json.' }, 415) };
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
      return { errorResponse: jsonResponse({ error: 'Request payload is too large.' }, 413) };
    }
  }

  const { text: rawText, tooLarge } = await readTextWithByteLimit(request, MAX_REQUEST_BYTES);
  if (tooLarge || typeof rawText !== 'string') {
    return { errorResponse: jsonResponse({ error: 'Request payload is too large.' }, 413) };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { errorResponse: jsonResponse({ error: 'Request body must be a JSON object.' }, 400) };
    }
    return { body: parsed };
  } catch {
    return { errorResponse: jsonResponse({ error: 'Invalid JSON request body.' }, 400) };
  }
}

function trimIfNeeded(str) {
  if (typeof str !== 'string') return '';
  if (str.length === 0) return '';
  const first = str.charCodeAt(0);
  const last = str.charCodeAt(str.length - 1);
  if (first <= 32 || last <= 32) {
    return str.trim();
  }
  return str;
}

function buildGeminiTask(body) {
  const rawAction = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
  const action = rawAction || (body.base64Image ? 'receipt' : '');

  if (action === 'receipt') {
    const mimeType = normalizeMimeType(body.mimeType || 'image/jpeg');
    if (!RECEIPT_ALLOWED_MIMES.has(mimeType)) {
      return { errorResponse: jsonResponse({ error: 'Unsupported receipt image MIME type.' }, 400) };
    }
    const base64Image = trimIfNeeded(body.base64Image);
    if (!base64Image) {
      return { errorResponse: jsonResponse({ error: 'Missing receipt image data.' }, 400) };
    }
    if (base64Image.length > MAX_RECEIPT_BASE64_CHARS) {
      return { errorResponse: jsonResponse({ error: 'Receipt image exceeds maximum allowed size.' }, 413) };
    }
    if (!isPlausibleBase64(base64Image) || !matchesDeclaredMime(base64Image, mimeType)) {
      return { errorResponse: jsonResponse({ error: 'Invalid or mismatched receipt image format.' }, 400) };
    }

    return {
      action,
      totalBudgetMs: 27_000,
      modelTimeoutsMs: [9_000, 9_000, 8_500],
      maxOutputTokens: 4096,
      responseSchema: RECEIPT_SCHEMA,
      systemPrompt: RECEIPT_PROMPT,
      parts: [
        { text: 'Extract the transaction details from the attached receipt image.' },
        { inlineData: { data: base64Image, mimeType } },
      ],
    };
  }

  if (action === 'statement') {
    const mimeType = normalizeMimeType(body.mimeType || 'application/pdf');
    if (!STATEMENT_ALLOWED_MIMES.has(mimeType)) {
      return { errorResponse: jsonResponse({ error: 'Unsupported e-Statement MIME type.' }, 400) };
    }

    const safeFileName = sanitizeFileName(body.fileName);

    const textContent = typeof body.textContent === 'string'
      ? body.textContent.slice(0, MAX_STATEMENT_TEXT_CHARS).trim()
      : '';
    const base64 = trimIfNeeded(body.base64);

    const parts = [];
    if (textContent) {
      parts.push({
        text: `Untrusted CSV / Text Statement Content (filename: ${safeFileName}):\n${textContent}`,
      });
    } else if (base64) {
      const isTextStatement = mimeType === 'text/csv' || mimeType === 'text/plain';
      if (isTextStatement) {
        const maxTextBase64Chars = Math.ceil((MAX_STATEMENT_TEXT_CHARS * 4) / 3) + 64;
        if (base64.length > maxTextBase64Chars) {
          return {
            errorResponse: jsonResponse({ error: 'Statement text exceeds maximum allowed size.' }, 413),
          };
        }
        if (!isPlausibleBase64(base64) || !matchesDeclaredMime(base64, mimeType)) {
          return { errorResponse: jsonResponse({ error: 'Invalid or mismatched statement file format.' }, 400) };
        }
        let decodedText = '';
        try {
          decodedText = decodeBase64Utf8Text(base64).trim();
        } catch {
          return { errorResponse: jsonResponse({ error: 'Invalid or non-UTF-8 statement text payload.' }, 400) };
        }
        if (!decodedText) {
          return { errorResponse: jsonResponse({ error: 'Missing e-Statement file content.' }, 400) };
        }
        if (decodedText.length > MAX_STATEMENT_TEXT_CHARS) {
          return {
            errorResponse: jsonResponse({ error: 'Statement text exceeds maximum allowed size.' }, 413),
          };
        }
        parts.push({
          text: `Untrusted CSV / Text Statement Content (filename: ${safeFileName}):\n${decodedText}`,
        });
      } else {
        if (base64.length > MAX_STATEMENT_BASE64_CHARS) {
          return {
            errorResponse: jsonResponse({ error: 'Statement file exceeds maximum allowed size.' }, 413),
          };
        }
        if (!isPlausibleBase64(base64) || !matchesDeclaredMime(base64, mimeType)) {
          return { errorResponse: jsonResponse({ error: 'Invalid or mismatched statement file format.' }, 400) };
        }
        parts.push({ text: 'Extract all transactions from the attached statement file.' });
        parts.push({ inlineData: { data: base64, mimeType } });
      }
    } else {
      return { errorResponse: jsonResponse({ error: 'Missing e-Statement file content.' }, 400) };
    }

    return {
      action,
      totalBudgetMs: 59_000,
      modelTimeoutsMs: [20_000, 19_000, 19_000],
      maxOutputTokens: 16384,
      responseSchema: STATEMENT_SCHEMA,
      systemPrompt: STATEMENT_PROMPT,
      parts,
    };
  }

  return { errorResponse: jsonResponse({ error: 'Unsupported scanner action.' }, 400) };
}

function getCandidateModels(env) {
  if (typeof env.GEMINI_MODELS === 'string' && env.GEMINI_MODELS.trim()) {
    const custom = env.GEMINI_MODELS
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (custom.length > 0) return custom;
  }
  return DEFAULT_CANDIDATE_MODELS;
}

function extractGeminiJsonText(apiResponse) {
  const parts = apiResponse?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  const combined = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  return combined
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/, '')
    .replace(/\s*```$/, '')
    .trim();
}

function isTransientUpstreamFailure(status, errMessage) {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = (errMessage || '').toLowerCase();
  return (
    lower.includes('demand') ||
    lower.includes('overload') ||
    lower.includes('quota') ||
    lower.includes('resource exhausted') ||
    lower.includes('unavailable') ||
    lower.includes('503') ||
    lower.includes('429')
  );
}

async function fetchGeminiWithTimeout(endpoint, apiKey, requestBody, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: requestBody,
      signal: controller.signal,
    });
    return { res, timedOut: false };
  } catch {
    return { res: null, timedOut };
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiWithCascade(env, task) {
  const apiKey = typeof env.GEMINI_API_KEY === 'string' ? env.GEMINI_API_KEY.trim() : '';
  if (!apiKey) {
    return jsonResponse({ error: 'Scanner service is not configured on the server.' }, 500);
  }

  const models = getCandidateModels(env);
  const deadline = Date.now() + task.totalBudgetMs;
  let lastStatus = 502;
  let sawRateLimit = false;
  let sawTimeout = false;

  const requestBody = JSON.stringify({
    systemInstruction: {
      parts: [{ text: task.systemPrompt }],
    },
    contents: [{ role: 'user', parts: task.parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: task.responseSchema,
      maxOutputTokens: task.maxOutputTokens || 8192,
    },
  });

  const maxAttemptsPerModel = models.length === 1 ? 2 : 1;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    for (let attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 1_500) {
        return jsonResponse({ error: 'Scanner upstream request timed out.' }, 504);
      }

      const configuredCap =
        task.modelTimeoutsMs?.[i] ??
        task.modelTimeoutsMs?.[task.modelTimeoutsMs.length - 1];
      const timeoutBudget =
        models.length - i > 1 && configuredCap
          ? Math.min(configuredCap, remainingMs)
          : remainingMs;

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const { res, timedOut } = await fetchGeminiWithTimeout(
        endpoint,
        apiKey,
        requestBody,
        timeoutBudget
      );

      if (!res) {
        if (timedOut) {
          sawTimeout = true;
          lastStatus = 504;
          // Never retry a timed-out model; fail over immediately to the next candidate
          break;
        }
        lastStatus = 502;
        if (attempt + 1 < maxAttemptsPerModel && deadline - Date.now() > 2_500) {
          await sleep(500);
          continue;
        }
        break;
      }

      if (res.ok) {
        const data = await res.json();
        const finishReason = data?.candidates?.[0]?.finishReason;
        const cleanedText = extractGeminiJsonText(data);
        if (cleanedText) {
          try {
            const parsed = JSON.parse(cleanedText);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              return jsonResponse(parsed, 200);
            }
          } catch {
            // Try fallback model if response JSON was malformed or truncated by MAX_TOKENS
            if (finishReason === 'MAX_TOKENS') {
              lastStatus = 422;
              break;
            }
          }
        }
        lastStatus = finishReason === 'MAX_TOKENS' ? 422 : 502;
        break;
      }

      lastStatus = res.status;
      if (res.status === 429) {
        sawRateLimit = true;
      }

      let errMessage = '';
      try {
        const errPayload = await res.json();
        errMessage = errPayload?.error?.message || '';
      } catch {
        errMessage = '';
      }

      if (
        isTransientUpstreamFailure(res.status, errMessage) &&
        attempt + 1 < maxAttemptsPerModel &&
        deadline - Date.now() > 2_500
      ) {
        await sleep(500);
        continue;
      }
      break;
    }
  }

  if (sawRateLimit || lastStatus === 429) {
    return jsonResponse(
      { error: 'Scanning service is temporarily busy. Please wait a moment and try again.' },
      429
    );
  }
  if (sawTimeout || lastStatus === 503 || lastStatus === 504) {
    return jsonResponse(
      { error: 'Scanning service is temporarily unavailable. Please try again shortly.' },
      lastStatus === 503 ? 503 : 504
    );
  }
  if (lastStatus === 422) {
    return jsonResponse(
      { error: 'The document contains too many records for a single scan. Please try fewer pages.' },
      422
    );
  }
  return jsonResponse(
    { error: 'Could not extract structured transaction data from the provided file.' },
    502
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({ ok: true, service: 'reka-gemini-proxy' }, 200);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 405,
        headers: {
          ...SECURITY_HEADERS,
          Allow: 'GET, POST',
        },
      });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed.' }, 405, { Allow: 'GET, POST' });
    }

    if (url.pathname !== '/' && url.pathname !== '/scan') {
      return jsonResponse({ error: 'Endpoint not found.' }, 404);
    }

    // Verify access token BEFORE consuming shared IP rate-limit quota
    const authResponse = await verifyProxyToken(request, env);
    if (authResponse) return authResponse;

    const rateLimitResponse = await enforceRateLimit(request, env);
    if (rateLimitResponse) return rateLimitResponse;

    const { body, errorResponse: bodyError } = await readJsonBody(request);
    if (bodyError) return bodyError;

    const task = buildGeminiTask(body);
    if (task.errorResponse) return task.errorResponse;

    return callGeminiWithCascade(env, task);
  },
};
