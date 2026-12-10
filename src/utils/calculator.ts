import { CurrencyType } from '../services/database';

/**
 * Pure, safe mathematical expression evaluator (no eval).
 * Supports +, -, ×, ÷ with proper operator precedence (BODMAS: ×/÷ evaluated before +/-).
 * Returns `NaN` on division by zero so UI can surface an explicit error instead of a bogus number.
 */
export function evaluateMathExpression(
  expr: string,
  currency?: CurrencyType,
  maxDigits?: number
): number {
  if (!expr) return 0;
  let clean = expr
    .replace(/\b(?:U\.S\.|US|USD|IDR|Rp\.?)\b/gi, ' ')
    .replace(/\$/g, ' ')
    .replace(/×/g, '*')
    .replace(/÷/g, '/');

  if (currency === 'IDR') {
    // Discard Indonesian trailing comma cents (,00 / ,50) per operand BEFORE removing thousand commas
    clean = clean.replace(/(\d),\d{1,2}(?=\s|$|[+\-*\/])/g, '$1');
    clean = clean.replace(/,/g, '');
    // Treat thousand-grouped dots like "15.000" or "1.500.000" as integer separators
    clean = clean.replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (m) => m.replace(/\./g, ''));
  } else {
    clean = clean.replace(/,/g, '');
  }

  const tokens = clean.match(/(?:\d+(?:\.\d+)?|\.\d+|[+\-*\/])/g);
  if (!tokens || tokens.length === 0) return 0;

  // Drop dangling trailing operator(s) if present (e.g. "1 + 2 +" -> "1 + 2")
  while (tokens.length > 0 && ['+', '-', '*', '/'].includes(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  if (tokens.length === 0) return 0;

  // Merge leading +/- and post-operator unary +/- onto the following number token
  // (e.g. "+50000" -> "50000", "5 * -2" -> ["5", "*", "-2"], "-.5 * 10" -> ["-0.5", "*", "10"])
  const mergedTokens: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = mergedTokens[mergedTokens.length - 1];
    const isUnaryPos = mergedTokens.length === 0 || ['+', '-', '*', '/'].includes(prev);
    if (
      isUnaryPos &&
      (t === '-' || t === '+') &&
      i + 1 < tokens.length &&
      /^(?:\d|\.\d)/.test(tokens[i + 1])
    ) {
      const numTok = tokens[i + 1].startsWith('.') ? `0${tokens[i + 1]}` : tokens[i + 1];
      mergedTokens.push(t === '-' ? '-' + numTok : numTok);
      i++;
    } else if (t.startsWith('.')) {
      mergedTokens.push(`0${t}`);
    } else {
      mergedTokens.push(t);
    }
  }
  if (mergedTokens.length === 0) return 0;

  // Enforce strict alternating operand / binary-operator structure so malformed expressions
  // such as "10 + * 5" or "* 5" return NaN instead of silently dropping terms.
  const isOp = (tok: string) => tok === '+' || tok === '-' || tok === '*' || tok === '/';
  if (mergedTokens.length % 2 === 0) return NaN;
  for (let i = 0; i < mergedTokens.length; i++) {
    if (i % 2 === 0) {
      if (isOp(mergedTokens[i]) || isNaN(parseFloat(mergedTokens[i]))) return NaN;
    } else if (!isOp(mergedTokens[i])) {
      return NaN;
    }
  }

  // Pass 1: Multiplication and Division (* and /)
  const pass1: string[] = [];
  for (let i = 0; i < mergedTokens.length; i++) {
    const token = mergedTokens[i];
    if (token === '*' || token === '/') {
      const prevVal = parseFloat(pass1.pop() || '0');
      const nextVal = parseFloat(mergedTokens[++i] || '0');
      if (isNaN(nextVal)) {
        return NaN;
      }
      if (token === '/' && nextVal === 0) {
        return NaN;
      }
      const res = token === '*' ? prevVal * nextVal : prevVal / nextVal;
      pass1.push(res.toString());
    } else {
      pass1.push(token);
    }
  }

  // Pass 2: Addition and Subtraction (+ and -)
  let result = parseFloat(pass1[0] || '0');
  if (isNaN(result)) return NaN;

  for (let i = 1; i < pass1.length; i += 2) {
    const op = pass1[i];
    const val = parseFloat(pass1[i + 1] || '0');
    if (isNaN(val)) return NaN;

    if (op === '+') result += val;
    else if (op === '-') result -= val;
  }

  if (isNaN(result) || !isFinite(result)) return NaN;
  const effectiveMaxDigits = maxDigits ?? (currency === 'USD' ? 9 : 13);
  const maxCap =
    currency === 'USD'
      ? Math.pow(10, effectiveMaxDigits) - 0.01
      : Math.pow(10, effectiveMaxDigits) - 1;
  const clamped = Math.min(Math.max(result, -maxCap), maxCap);
  if (currency === 'IDR') {
    return Math.round(clamped);
  }
  return Math.round(clamped * 100) / 100;
}

/**
 * Returns true if the expression contains at least one binary math operator (+, -, ×, ÷).
 */
export function hasMathOperator(expr: string): boolean {
  if (!expr) return false;
  const withoutLeadingMinus = expr.trimStart().replace(/^-/, '');
  return /[+\-×÷*/]/.test(withoutLeadingMinus);
}

/**
 * Normalizes expression spacing while preserving the trailing space after a trailing operator
 * (e.g. "50000 + " stays "50000 + ", and "50000 +2" becomes "50000 + 2").
 */
export function normalizeExpressionSpacing(raw: string): string {
  const trimmedStart = (raw || '').replace(/^\s+/, '');
  if (!trimmedStart) return '0';

  const normalized = trimmedStart
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    // Ensure binary operators always have single spaces around them
    .replace(/(\d|\.)\s*([+\-×÷])\s*/g, '$1 $2 ');

  // Strip accidental leading operator if first operand was deleted
  const cleanedLeading = normalized.replace(/^[+×÷]\s*/, '').replace(/^-\s+/, '');
  if (!cleanedLeading) return '0';

  if (/\s[+\-×÷]\s+$/.test(cleanedLeading)) {
    return cleanedLeading.replace(/\s+$/, ' ');
  }
  if (/\s[+\-×÷]$/.test(cleanedLeading)) {
    return cleanedLeading + ' ';
  }
  return cleanedLeading.trimEnd() || '0';
}

/**
 * Sanitizes a single numeric operand token (strips leading zeros, enforces maxDigits,
 * collapses duplicate decimal points in USD, removes decimals in IDR).
 */
function sanitizeNumericOperand(
  token: string,
  currency: CurrencyType,
  maxDigits: number
): string {
  if (!token) return '';
  const isNeg = token.startsWith('-');
  const abs = (isNeg ? token.slice(1) : token).replace(/,/g, '');
  if (!abs) return '';

  if (currency === 'IDR') {
    // Preserve IDR thousand-grouped strings (e.g. "50.000", "1.250.000") instead of truncating after '.'
    const digitsOnly = /^\d{1,3}(?:\.\d{3})+$/.test(abs)
      ? abs.replace(/\./g, '')
      : (abs.split('.')[0] || '').replace(/\D/g, '');
    const stripped = digitsOnly.replace(/^0+(?=\d)/, '').slice(0, maxDigits) || '0';
    return (isNeg && stripped !== '0' ? '-' : '') + stripped;
  }

  // USD: allow at most 1 decimal point, maxDigits integer digits, max 2 decimal digits
  const dotIdx = abs.indexOf('.');
  if (dotIdx === -1) {
    const intDigits = abs.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits) || '0';
    return (isNeg && intDigits !== '0' ? '-' : '') + intDigits;
  }
  const intRaw = abs.slice(0, dotIdx).replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits) || '0';
  const decRaw = abs.slice(dotIdx + 1).replace(/\D/g, '').slice(0, 2);
  return (isNeg ? '-' : '') + `${intRaw}.${decRaw}`;
}

/**
 * Sanitizes an input expression for the target currency & digit cap.
 * Collapses duplicate operators, normalizes leading zeros, and prevents double-dots.
 */
export function sanitizeExpressionForCurrency(
  expr: string,
  currency: CurrencyType,
  maxDigits: number = currency === 'IDR' ? 13 : 9
): string {
  if (!expr || expr === '0') return '0';
  const normalized = normalizeExpressionSpacing(expr);
  const parts = normalized.split(' ');
  const cleaned: string[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (['+', '-', '×', '÷', '*', '/'].includes(part)) {
      const op = part === '*' ? '×' : part === '/' ? '÷' : part;
      // Avoid consecutive operators or leading operator
      if (cleaned.length === 0) continue;
      if (['+', '-', '×', '÷'].includes(cleaned[cleaned.length - 1])) {
        cleaned[cleaned.length - 1] = op;
      } else {
        cleaned.push(op);
      }
      continue;
    }
    cleaned.push(sanitizeNumericOperand(part, currency, maxDigits));
  }

  if (cleaned.length === 0) return '0';
  const joined = cleaned.join(' ');
  const hadTrailingOp = ['+', '-', '×', '÷'].includes(cleaned[cleaned.length - 1]);
  return hadTrailingOp ? `${joined} ` : joined;
}

/**
 * Format expression numbers with currency-appropriate thousand separators
 */
export function formatExpressionDisplay(expr: string, currency: CurrencyType): string {
  if (!expr || expr === '0') return '0';
  const normalized = normalizeExpressionSpacing(expr);
  const parts = normalized.split(' ');

  return parts
    .map((part) => {
      if (['+', '-', '×', '÷', '*', '/'].includes(part)) {
        return part === '*' ? '×' : part === '/' ? '÷' : part;
      }
      if (!part) return '';

      if (currency === 'IDR') {
        const isNeg = part.startsWith('-');
        const absStr = isNeg ? part.slice(1) : part;
        // In IDR, decimal parts do not exist - discard any decimal portion completely
        const intPart = absStr.split('.')[0] || '0';
        const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        return (isNeg ? '-' : '') + intFormatted;
      } else {
        const sub = part.split('.');
        sub[0] = sub[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return sub.join('.');
      }
    })
    .join(' ');
}

/**
 * Maps a formatted expression cursor position (0..formatted.length)
 * to raw expression character index (0..raw.length).
 */
export function formattedToRawCursor(
  formatted: string,
  raw: string,
  formattedCursor: number,
  currency: CurrencyType
): number {
  if (formattedCursor <= 0) return 0;
  if (formattedCursor >= formatted.length) return raw.length;

  const sep = currency === 'IDR' ? '.' : ',';
  let rawCount = 0;
  for (let i = 0; i < formattedCursor; i++) {
    if (formatted[i] === sep) continue;
    rawCount++;
  }
  return Math.min(rawCount, raw.length);
}

/**
 * Maps a raw character index (0..raw.length)
 * to formatted expression cursor position (0..formatted.length).
 */
export function rawToFormattedCursor(
  formatted: string,
  raw: string,
  rawCursor: number,
  currency: CurrencyType
): number {
  if (rawCursor <= 0) return 0;
  if (rawCursor >= raw.length) return formatted.length;

  const sep = currency === 'IDR' ? '.' : ',';
  let countedRaw = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (formatted[i] === sep) continue;
    countedRaw++;
    if (countedRaw === rawCursor) {
      return i + 1;
    }
  }
  return formatted.length;
}

/**
 * Compute the next expression state when a keypad button is pressed at a specific raw cursor position.
 */
export function calculateNextExpressionWithCursor(
  currentExpr: string,
  key: string,
  currency: CurrencyType,
  rawCursor: number,
  maxDigits: number = currency === 'IDR' ? 13 : 9
): { nextExpr: string; nextRawCursor: number } {
  const rawInput = currentExpr || '0';
  const clampedInputCursor = Math.max(0, Math.min(rawCursor, rawInput.length));
  let expr = normalizeExpressionSpacing(rawInput);
  if (currency === 'IDR' && expr.includes('.')) {
    expr = sanitizeExpressionForCurrency(expr, 'IDR', maxDigits);
  }
  let validCursor = Math.max(0, Math.min(clampedInputCursor, expr.length));
  if (expr !== rawInput) {
    if (clampedInputCursor === 0) {
      validCursor = 0;
    } else {
      const prefixNorm = normalizeExpressionSpacing(rawInput.slice(0, clampedInputCursor));
      const adjustedPrefix =
        currency === 'IDR' && prefixNorm.includes('.')
          ? sanitizeExpressionForCurrency(prefixNorm, 'IDR', maxDigits)
          : prefixNorm;
      validCursor = Math.max(0, Math.min(adjustedPrefix.length, expr.length));
    }
  }

  // Clear all
  if (key === 'C') {
    return { nextExpr: '0', nextRawCursor: 1 };
  }

  // Backspace (⌫)
  if (key === '⌫') {
    if (validCursor <= 0) {
      return { nextExpr: expr, nextRawCursor: 0 };
    }
    // Check if deleting a math operator padded with spaces e.g. " + " or " +"
    const before3 = expr.slice(Math.max(0, validCursor - 3), validCursor);
    const before2 = expr.slice(Math.max(0, validCursor - 2), validCursor);
    let deleteCount = 1;
    let rightStart = validCursor;
    let keepLeadingOpSpace = false;
    if ([' + ', ' - ', ' × ', ' ÷ '].includes(before3)) {
      deleteCount = 3;
    } else if ([' +', ' -', ' ×', ' ÷'].includes(before2)) {
      deleteCount = 2;
      if (expr[validCursor] === ' ') {
        rightStart = validCursor + 1;
      }
    } else if (
      expr[validCursor - 1] === ' ' &&
      /^[+\-×÷]/.test(expr.slice(validCursor)) &&
      validCursor >= 2
    ) {
      // Cursor is after the space before an operator ("50 |+ 20"): delete the digit before the space
      deleteCount = 2;
      keepLeadingOpSpace = true;
    }
    const left = expr.slice(0, validCursor - deleteCount);
    const right = (keepLeadingOpSpace ? ' ' : '') + expr.slice(rightStart);
    const rawCombined = left + right;
    const nextExpr = sanitizeExpressionForCurrency(rawCombined, currency, maxDigits);
    const nextRawCursor =
      nextExpr === '0' && !rawCombined.trim()
        ? 1
        : Math.min(Math.max(0, validCursor - deleteCount), nextExpr.length);
    return { nextExpr, nextRawCursor };
  }

  // Equal / Evaluate
  if (key === '=') {
    const evaluated = evaluateMathExpression(expr, currency, maxDigits);
    if (isNaN(evaluated) || !isFinite(evaluated)) {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    const nextExpr = Math.max(0, evaluated).toString();
    return { nextExpr, nextRawCursor: nextExpr.length };
  }

  // Math Operators (+, -, ×, ÷)
  if (['+', '-', '×', '÷'].includes(key)) {
    if (expr === '0') {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    const left = expr.slice(0, validCursor);
    const right = expr.slice(validCursor);
    if (!left.trim()) {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    if (
      left.endsWith(' + ') ||
      left.endsWith(' - ') ||
      left.endsWith(' × ') ||
      left.endsWith(' ÷ ')
    ) {
      const replacedLeft = left.slice(0, -3) + ' ' + key + ' ';
      return {
        nextExpr: replacedLeft + right,
        nextRawCursor: replacedLeft.length,
      };
    }
    if (
      left.endsWith(' +') ||
      left.endsWith(' -') ||
      left.endsWith(' ×') ||
      left.endsWith(' ÷')
    ) {
      const replacedLeft = left.slice(0, -2) + ' ' + key + ' ';
      const cleanRight = right.startsWith(' ') ? right.slice(1) : right;
      return {
        nextExpr: replacedLeft + cleanRight,
        nextRawCursor: replacedLeft.length,
      };
    }
    // If cursor sits immediately before an existing operator (e.g. "50| + 20"), replace that operator
    const rightOpMatch = right.match(/^\s*[+\-×÷]\s*/);
    if (rightOpMatch) {
      const replacedLeft = left.trimEnd() + ' ' + key + ' ';
      const cleanRight = right.slice(rightOpMatch[0].length);
      return {
        nextExpr: replacedLeft + cleanRight,
        nextRawCursor: replacedLeft.length,
      };
    }
    const insertedLeft = left + ' ' + key + ' ';
    return {
      nextExpr: insertedLeft + right,
      nextRawCursor: insertedLeft.length,
    };
  }

  // Helper: normalize cursor sitting immediately after or right before an operator
  // ("50 +| 20" -> left="50 + ", right="20"; "50 |+ 20" -> left="50", right=" + 20")
  const splitForInsert = () => {
    const rawLeft = expr.slice(0, validCursor);
    const rawRight = expr.slice(validCursor);
    if (/\s[+\-×÷]$/.test(rawLeft)) {
      return {
        left: rawLeft + ' ',
        right: rawRight.startsWith(' ') ? rawRight.slice(1) : rawRight,
      };
    }
    if (rawLeft.endsWith(' ') && /^[+\-×÷]/.test(rawRight)) {
      return {
        left: rawLeft.slice(0, -1),
        right: ' ' + rawRight,
      };
    }
    return { left: rawLeft, right: rawRight };
  };

  // Decimal Point (USD only, max 2 decimals)
  if (key === '.') {
    if (currency === 'IDR') return { nextExpr: expr, nextRawCursor: validCursor };
    if (expr === '0') {
      return { nextExpr: '0.', nextRawCursor: 2 };
    }
    const { left, right } = splitForInsert();
    const leftPart = left.split(/ [+\-×÷] /).pop() || '';
    const rightPart = right.split(/ [+\-×÷] /)[0] || '';
    if ((leftPart + rightPart).includes('.')) {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    // Truncate any digits after the inserted decimal point to max 2 USD decimal places
    const cappedRightDecimals = rightPart.slice(0, 2);
    const tailAfterRightPart = right.slice(rightPart.length);
    const cleanRight = cappedRightDecimals + tailAfterRightPart;
    if (!leftPart || leftPart === '0') {
      const nextLeft = (left === '0' ? '' : left.endsWith('0') ? left.slice(0, -1) : left) + '0.';
      return { nextExpr: nextLeft + cleanRight, nextRawCursor: nextLeft.length };
    }
    return { nextExpr: left + '.' + cleanRight, nextRawCursor: left.length + 1 };
  }

  // Thousand Shortcut (IDR only, maxDigits limit)
  if (key === '000') {
    if (expr === '0' || currency !== 'IDR') return { nextExpr: expr, nextRawCursor: validCursor };
    const { left, right } = splitForInsert();
    const leftPart = left.split(/ [+\-×÷] /).pop() || '';
    const rightPart = right.split(/ [+\-×÷] /)[0] || '';
    if (!leftPart || leftPart === '0') {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    const totalDigits = (leftPart + rightPart).replace(/\D/g, '').length;
    if (totalDigits >= maxDigits) return { nextExpr: expr, nextRawCursor: validCursor };
    const allowed = Math.min(3, maxDigits - totalDigits);
    if (allowed <= 0) return { nextExpr: expr, nextRawCursor: validCursor };
    const zeros = '0'.repeat(allowed);
    return {
      nextExpr: left + zeros + right,
      nextRawCursor: left.length + allowed,
    };
  }

  // Digits (0 - 9)
  if (/^[0-9]$/.test(key)) {
    if (expr === '0') {
      return { nextExpr: key, nextRawCursor: 1 };
    }
    const { left, right } = splitForInsert();
    const leftPart = left.split(/ [+\-×÷] /).pop() || '';
    const rightPart = right.split(/ [+\-×÷] /)[0] || '';

    // Prevent leading "00" or "05" on a new operand, before non-zero digits, or before ".5"
    if (leftPart === '' && rightPart.length > 0 && !rightPart.startsWith('.') && key === '0') {
      return { nextExpr: expr, nextRawCursor: validCursor };
    }
    if (leftPart === '0') {
      if (key === '0') {
        return { nextExpr: expr, nextRawCursor: validCursor };
      }
      const replacedLeft = left.slice(0, -1) + key;
      return {
        nextExpr: replacedLeft + right,
        nextRawCursor: replacedLeft.length,
      };
    }

    const fullOperand = leftPart + rightPart;
    if (fullOperand.includes('.')) {
      if (leftPart.includes('.')) {
        // Cursor is in the decimal portion: enforce max 2 decimal digits
        const decPart = fullOperand.split('.')[1] || '';
        if (decPart.length >= 2) return { nextExpr: expr, nextRawCursor: validCursor };
      } else {
        // Cursor is in the integer portion before '.': enforce maxDigits on integer digits
        const intDigits = (fullOperand.split('.')[0] || '').replace(/\D/g, '').length;
        if (intDigits >= maxDigits) return { nextExpr: expr, nextRawCursor: validCursor };
      }
    } else {
      const intDigits = fullOperand.replace(/\D/g, '').length;
      if (intDigits >= maxDigits) return { nextExpr: expr, nextRawCursor: validCursor };
    }
    return {
      nextExpr: left + key + right,
      nextRawCursor: left.length + 1,
    };
  }

  return { nextExpr: expr, nextRawCursor: validCursor };
}

/**
 * Quick increment presets tailored to active currency
 */
export function getQuickPresets(
  currency: CurrencyType
): { label: string; amount: number }[] {
  if (currency === 'IDR') {
    return [
      { label: '+10k', amount: 10000 },
      { label: '+50k', amount: 50000 },
      { label: '+100k', amount: 100000 },
      { label: '+500k', amount: 500000 },
    ];
  }
  return [
    { label: '+$5', amount: 5 },
    { label: '+$10', amount: 10 },
    { label: '+$25', amount: 25 },
    { label: '+$50', amount: 50 },
  ];
}
