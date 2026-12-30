import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Pressable,
  TextInputSelectionChangeEvent,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Delete } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { BottomSheetModal } from '../BottomSheetModal';

export interface QuantityValidationState {
  blocked?: boolean;
  message?: string;
}

export interface QuantityInputModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  initialValue?: string;
  /** Optional unit label displayed cleanly beside the value (e.g. 'g', 'lots', 'SGD'). */
  unitLabel?: string;
  /** Maximum fractional digits allowed. Set to 0 for integer-only units (e.g. JPY, KRW). */
  maxDecimals?: number;
  /** Maximum integer digits allowed before the decimal separator. */
  maxIntegerDigits?: number;
  /** Allow confirming empty/0 to clear optional quantity. Defaults to true. */
  allowZero?: boolean;
  /** Masks repeated numbers on CTA when privacy mode is active. */
  privacyMode?: boolean;
  /** Optional quick-fill buttons (e.g. 25%, 50%, Max for Sell trades). */
  quickValues?: { label: string; value: number }[];
  /** Optional domain validator to block confirm and show an inline warning. */
  validateQuantity?: (numericVal: number) => QuantityValidationState | null;
  onConfirm: (normalizedStr: string, numericVal: number) => void | Promise<void>;
  onClose: () => void;
}

/**
 * Sanitizes pasted or initial quantity text (handles both "1,25" and "1.25",
 * plus EU/ID "1.250,5" or US "1,250.5" thousand separators).
 */
export function sanitizeQuantityText(
  raw: string,
  maxDecimals: number = 6,
  maxIntegerDigits: number = 12
): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Keep only digits, dots, and commas
  let cleaned = trimmed.replace(/[^0-9.,]/g, '');
  if (!cleaned) return '';

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    // Whichever separator appears last is the decimal separator
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) || []).length;
    if (commaCount > 1) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  } else if (hasDot) {
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      cleaned = cleaned.replace(/\./g, '');
    }
  }

  const parts = cleaned.split('.');
  let intPart = (parts[0] || '').replace(/^0+(?=\d)/, '');
  if (intPart.length > maxIntegerDigits) {
    intPart = intPart.slice(0, maxIntegerDigits);
  }

  if (maxDecimals <= 0) {
    return intPart === '0' ? '' : intPart;
  }

  if (parts.length > 1) {
    const decPart = parts.slice(1).join('').slice(0, maxDecimals);
    const safeInt = intPart || '0';
    return `${safeInt}.${decPart}`;
  }

  return intPart;
}

/**
 * Formats a clean numeric quantity string for storage/callback without trailing dots or zeros.
 */
function finalizeQuantityString(raw: string, maxDecimals: number): { str: string; num: number } {
  const cleaned = sanitizeQuantityText(raw, maxDecimals);
  if (!cleaned) return { str: '', num: 0 };
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return { str: '', num: 0 };
  if (maxDecimals <= 0) {
    const rounded = Math.round(num);
    return { str: String(rounded), num: rounded };
  }
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(num * factor) / factor;
  // Strip floating noise & trailing zeros while never emitting scientific notation
  const str = rounded.toFixed(maxDecimals).replace(/\.?0+$/, '');
  return { str, num: rounded };
}

export const QuantityInputModal: React.FC<QuantityInputModalProps> = ({
  visible,
  title = 'Quantity',
  subtitle,
  initialValue = '',
  unitLabel = '',
  maxDecimals = 6,
  maxIntegerDigits = 12,
  allowZero = true,
  privacyMode = false,
  quickValues,
  validateQuantity,
  onConfirm,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [rawVal, setRawVal] = useState<string>('');
  const rawValRef = useRef<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [programmaticSelection, setProgrammaticSelection] = useState<
    { start: number; end: number } | undefined
  >(undefined);
  const programmaticSelectionRef = useRef<{ start: number; end: number } | undefined>(undefined);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const allowDecimal = maxDecimals > 0;

  useSyncOnChange([visible], () => {
    if (visible) {
      const seeded = sanitizeQuantityText(initialValue, maxDecimals, maxIntegerDigits);
      setRawVal(seeded);
      setProgrammaticSelection(undefined);
    }
  });

  useEffect(() => {
    rawValRef.current = rawVal;
  }, [rawVal]);

  useEffect(() => {
    if (!visible) return;
    const seeded = sanitizeQuantityText(initialValue, maxDecimals, maxIntegerDigits);
    rawValRef.current = seeded;
    const pos = seeded.length;
    selectionRef.current = { start: pos, end: pos };
    programmaticSelectionRef.current = undefined;
  }, [visible, initialValue, maxDecimals, maxIntegerDigits]);

  const commitState = (nextStr: string, nextCursor?: number, forceCursor = false) => {
    rawValRef.current = nextStr;
    setRawVal(nextStr);
    const pos =
      nextCursor !== undefined
        ? Math.min(Math.max(0, nextCursor), nextStr.length)
        : nextStr.length;
    const nextSel = { start: pos, end: pos };
    selectionRef.current = nextSel;
    if (forceCursor) {
      programmaticSelectionRef.current = nextSel;
      setProgrammaticSelection(nextSel);
    } else if (programmaticSelectionRef.current !== undefined) {
      programmaticSelectionRef.current = undefined;
      setProgrammaticSelection(undefined);
    }
  };

  const numericValue = useMemo(() => {
    if (!rawVal) return 0;
    const n = Number(rawVal);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [rawVal]);

  const customValidation = validateQuantity ? validateQuantity(numericValue) : null;
  const isBlocked =
    (!allowZero && numericValue <= 0) || Boolean(customValidation?.blocked);

  const handleSelectionChange = (e: TextInputSelectionChangeEvent) => {
    const sel = e.nativeEvent.selection;
    selectionRef.current = sel;
    if (programmaticSelectionRef.current !== undefined) {
      programmaticSelectionRef.current = undefined;
      setProgrammaticSelection(undefined);
    }
  };

  const handleKeyPress = (key: string) => {
    const current = rawValRef.current;
    const curLen = current.length;
    const selStart = Math.min(Math.max(0, selectionRef.current.start), curLen);
    const selEnd = Math.min(Math.max(0, selectionRef.current.end), curLen);
    const minPos = Math.min(selStart, selEnd);
    const maxPos = Math.max(selStart, selEnd);
    const hasSelection = minPos !== maxPos;

    if (key === '⌫') {
      if (!current) return;
      if (hasSelection) {
        const next = current.slice(0, minPos) + current.slice(maxPos);
        AppHaptics.selection();
        commitState(next, minPos, minPos < next.length);
        return;
      }
      if (minPos === 0) return;
      const next = current.slice(0, minPos - 1) + current.slice(minPos);
      AppHaptics.selection();
      commitState(next, minPos - 1, minPos - 1 < next.length);
      return;
    }

    const base = current.slice(0, minPos) + current.slice(maxPos);

    // Both ',' and '.' act as clean decimal separator (matching Android's default numpad)
    if (key === '.' || key === ',') {
      if (!allowDecimal) return;
      if (base.includes('.')) return;

      let next: string;
      let nextPos: number;
      if (minPos === 0) {
        const suffix = base.slice(0, maxDecimals);
        next = `0.${suffix}`;
        nextPos = 2;
      } else {
        const left = base.slice(0, minPos);
        const right = base.slice(minPos).slice(0, maxDecimals);
        next = `${left}.${right}`;
        nextPos = left.length + 1;
      }
      AppHaptics.selection();
      commitState(next, nextPos, nextPos < next.length || hasSelection);
      return;
    }

    // Digits ('0'-'9', '00', '000')
    if (/^\d+$/.test(key)) {
      if ((key === '00' || key === '000') && (!base || base === '0')) {
        return;
      }

      let left = base.slice(0, minPos);
      const right = base.slice(minPos);

      // Replace solitary leading '0' with typed non-zero digit when typing at end
      if (left === '0' && !right.startsWith('.') && key !== '0') {
        left = '';
      }

      const candidate = `${left}${key}${right}`;
      const [intPart = '', decPart] = candidate.split('.');

      // Prevent leading double zeros like "00" before decimal
      if (intPart.length > 1 && intPart.startsWith('0')) {
        return;
      }
      if (intPart.length > maxIntegerDigits) {
        return;
      }
      if (decPart !== undefined && decPart.length > maxDecimals) {
        return;
      }

      const nextPos = left.length + key.length;
      AppHaptics.selection();
      commitState(candidate, nextPos, nextPos < candidate.length || hasSelection);
    }
  };

  const handleChangeText = (nextText: string) => {
    const current = rawValRef.current;
    if (nextText === current) return;
    const sanitized = sanitizeQuantityText(nextText, maxDecimals, maxIntegerDigits);
    AppHaptics.selection();
    commitState(sanitized, sanitized.length, false);
    inputRef.current?.blur();
  };

  const handleClear = () => {
    if (!rawValRef.current) return;
    AppHaptics.light();
    commitState('', 0, false);
  };

  const handleQuickFill = (val: number) => {
    const fixedStr = Number.isFinite(val) ? val.toFixed(Math.max(0, maxDecimals)) : '';
    const { str } = finalizeQuantityString(fixedStr, maxDecimals);
    AppHaptics.selection();
    commitState(str, str.length, false);
  };

  const handleConfirm = async () => {
    if (saving || isBlocked) return;
    AppHaptics.light();
    setSaving(true);
    try {
      const { str, num } = finalizeQuantityString(rawValRef.current, maxDecimals);
      await onConfirm(str, num);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const inputFontSize =
    rawVal.length > 18 ? 22 : rawVal.length > 13 ? 28 : 36;

  const cleanUnit = unitLabel.trim();
  const ctaLabel = useMemo(() => {
    if (isBlocked) return 'Apply';
    const { str, num } = finalizeQuantityString(rawVal, maxDecimals);
    if (num <= 0) {
      return allowZero ? 'Clear Quantity' : 'Apply';
    }
    if (privacyMode) return 'Apply';
    return cleanUnit ? `Apply ${str} ${cleanUnit}` : `Apply ${str}`;
  }, [isBlocked, rawVal, maxDecimals, allowZero, privacyMode, cleanUnit]);

  const keyHitSlop = { top: 4, bottom: 4, left: 4, right: 4 };
  const keyRetention = { top: 16, bottom: 16, left: 16, right: 16 };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader title={title} subtitle={subtitle} onClose={onClose} />

      <ScrollView
        style={styles.topScroll}
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.topScrollContent}
      >
        {/* Fixed-Bounds Frameless Hero Quantity Input (Zero Cursor Shift) */}
        <Pressable
          style={styles.heroStage}
          onPress={() => inputRef.current?.focus()}
          accessible={false}
        >
          <View style={styles.heroInputRow}>
            <TextInput
              ref={inputRef}
              style={[
                styles.heroTextInput,
                { fontSize: inputFontSize, lineHeight: Math.round(inputFontSize * 1.18) },
                Boolean(customValidation?.blocked && customValidation?.message) &&
                  styles.heroTextInputError,
              ]}
              showSoftInputOnFocus={false}
              contextMenuHidden={false}
              selectTextOnFocus={false}
              value={rawVal}
              selection={programmaticSelection}
              placeholder="0"
              placeholderTextColor={Palette.mutedSoft}
              onChangeText={handleChangeText}
              onSelectionChange={handleSelectionChange}
              cursorColor={Palette.primary}
              selectionColor={Palette.primary + '2E'}
              multiline={false}
              autoCorrect={false}
              autoCapitalize="none"
              scrollEnabled={rawVal.length > 15}
            />

            {cleanUnit ? (
              <Text style={styles.unitSuffix} numberOfLines={1}>
                {cleanUnit}
              </Text>
            ) : null}
          </View>

          <View style={styles.subHeroSlot}>
            {customValidation?.message ? (
              <Text style={styles.inlineErrorText} numberOfLines={1}>
                {customValidation.message}
              </Text>
            ) : !allowZero && rawVal !== '' && numericValue <= 0 ? (
              <Text style={styles.inlineErrorText} numberOfLines={1}>
                Enter a quantity greater than zero.
              </Text>
            ) : rawVal !== '' ? (
              <TouchableOpacity
                onPress={handleClear}
                activeOpacity={0.65}
                hitSlop={{ top: 8, bottom: 8, left: 14, right: 14 }}
                accessibilityRole="button"
                accessibilityLabel="Clear quantity"
              >
                <Text style={styles.clearSubtleLink}>Clear</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.hintText}>
                {allowDecimal ? 'Tap . or , for decimals' : 'Whole numbers only'}
              </Text>
            )}
          </View>
        </Pressable>

        {quickValues && quickValues.length > 0 ? (
          <View style={styles.quickRow}>
            {quickValues.map((q) => (
              <Pressable
                key={q.label}
                style={({ pressed }) => [
                  styles.quickChip,
                  pressed && styles.quickChipPressed,
                ]}
                onPressIn={() => handleQuickFill(q.value)}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel={`Set quantity to ${q.label}`}
              >
                <Text style={styles.quickChipText}>{q.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {/* Fixed Non-Scrollable Android-Style Numeric Keypad Dock (0ms Pressable response) */}
      <View
        style={[
          styles.keypadDock,
          { paddingBottom: Math.max(insets.bottom, 14) + 6 },
        ]}
      >
        <View style={styles.keypadDivider} />

        <View style={styles.keypadGrid}>
          {/* Row 1: 1 2 3 */}
          <View style={styles.keypadRow}>
            {(['1', '2', '3'] as const).map((digit) => (
              <Pressable
                key={digit}
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress(digit)}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel={digit}
              >
                <Text style={styles.keypadDigit}>{digit}</Text>
              </Pressable>
            ))}
          </View>

          {/* Row 2: 4 5 6 */}
          <View style={styles.keypadRow}>
            {(['4', '5', '6'] as const).map((digit) => (
              <Pressable
                key={digit}
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress(digit)}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel={digit}
              >
                <Text style={styles.keypadDigit}>{digit}</Text>
              </Pressable>
            ))}
          </View>

          {/* Row 3: 7 8 9 */}
          <View style={styles.keypadRow}>
            {(['7', '8', '9'] as const).map((digit) => (
              <Pressable
                key={digit}
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress(digit)}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel={digit}
              >
                <Text style={styles.keypadDigit}>{digit}</Text>
              </Pressable>
            ))}
          </View>

          {/* Row 4: Android default numpad bottom row — ','  '0'  '.' (or '00' '0' '000' for integer units) */}
          <View style={styles.keypadRow}>
            {allowDecimal ? (
              <Pressable
                style={({ pressed }) => [styles.punctKey, pressed && styles.punctKeyPressed]}
                onPressIn={() => handleKeyPress(',')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Comma decimal separator"
              >
                <Text style={styles.keypadPunct}>,</Text>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress('00')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Double zero"
              >
                <Text style={styles.keypadMultiZero}>00</Text>
              </Pressable>
            )}

            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('0')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="0"
            >
              <Text style={styles.keypadDigit}>0</Text>
            </Pressable>

            {allowDecimal ? (
              <Pressable
                style={({ pressed }) => [styles.punctKey, pressed && styles.punctKeyPressed]}
                onPressIn={() => handleKeyPress('.')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Dot decimal separator"
              >
                <Text style={styles.keypadPunct}>.</Text>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress('000')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Triple zero"
              >
                <Text style={styles.keypadMultiZero}>000</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* Unified Bottom Action Bar: [ C ] [ ⌫ ] [ Apply ... ] */}
        <View style={styles.actionRow}>
          <Pressable
            style={({ pressed }) => [
              styles.clearActionKey,
              pressed && styles.clearActionKeyPressed,
            ]}
            onPressIn={handleClear}
            unstable_pressDelay={0}
            hitSlop={keyHitSlop}
            pressRetentionOffset={keyRetention}
            accessibilityRole="button"
            accessibilityLabel="Clear quantity"
          >
            <Text style={styles.clearActionText}>C</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.backspaceActionKey,
              pressed && styles.backspaceActionKeyPressed,
            ]}
            onPressIn={() => handleKeyPress('⌫')}
            onLongPress={handleClear}
            delayLongPress={360}
            unstable_pressDelay={0}
            hitSlop={keyHitSlop}
            pressRetentionOffset={keyRetention}
            accessibilityRole="button"
            accessibilityLabel="Backspace, long press to clear"
          >
            <Delete size={21} color={Palette.ink} />
          </Pressable>

          <TouchableOpacity
            style={[
              styles.confirmBtn,
              (saving || isBlocked) && styles.confirmBtnDisabled,
            ]}
            onPress={handleConfirm}
            disabled={saving || isBlocked}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={ctaLabel}
            accessibilityState={{ disabled: saving || isBlocked, busy: saving }}
          >
            {saving ? (
              <>
                <ActivityIndicator
                  size="small"
                  color={Palette.white}
                  style={{ marginRight: 8 }}
                />
                <Text style={styles.confirmBtnText}>Saving...</Text>
              </>
            ) : (
              <Text
                style={[
                  styles.confirmBtnText,
                  (saving || isBlocked) && styles.confirmBtnTextDisabled,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {ctaLabel}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetCanvas: {
    backgroundColor: Palette.canvas,
  },
  topScroll: {
    flexShrink: 1,
  },
  topScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 6,
  },
  heroStage: {
    width: '100%',
    paddingTop: 8,
    paddingBottom: 10,
  },
  heroInputRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'baseline',
    minHeight: 48,
    gap: 8,
  },
  heroTextInput: {
    ...Typography.display,
    flex: 1,
    fontSize: 36,
    fontWeight: '700',
    color: Palette.ink,
    letterSpacing: -0.6,
    padding: 0,
    margin: 0,
    textAlign: 'left',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  heroTextInputError: {
    color: Palette.error,
  },
  unitSuffix: {
    ...Typography.mono,
    fontSize: 18,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  subHeroSlot: {
    minHeight: 22,
    justifyContent: 'center',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  inlineErrorText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.error,
  },
  clearSubtleLink: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
  },
  hintText: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.mutedSoft,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  quickChip: {
    flex: 1,
    height: 36,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  quickChipText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.bodyStrong,
  },

  /* ── Non-Scrollable Android-Style Keypad Dock ─────────────────────────── */
  keypadDock: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  keypadDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginBottom: 8,
  },
  keypadGrid: {
    gap: 6,
    marginBottom: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 8,
  },
  digitKey: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  digitKeyPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.06)',
  },
  punctKey: {
    flex: 1,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surfaceSoft,
  },
  punctKeyPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  keypadDigit: {
    ...Typography.body,
    fontSize: 24,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  keypadPunct: {
    ...Typography.body,
    fontSize: 26,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },
  keypadMultiZero: {
    ...Typography.mono,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },

  /* ── Unified Bottom Action Row ────────────────────────────────────────── */
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  clearActionKey: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearActionKeyPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  clearActionText: {
    ...Typography.body,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  backspaceActionKey: {
    width: 60,
    height: 52,
    borderRadius: 14,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backspaceActionKeyPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  confirmBtn: {
    flex: 1,
    height: 52,
    backgroundColor: Palette.primary,
    borderRadius: 14,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  confirmBtnTextDisabled: {
    color: Palette.muted,
  },
});
