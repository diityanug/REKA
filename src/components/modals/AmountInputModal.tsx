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
import { CurrencyType } from '../../types';
import { AppHaptics } from '../../utils/haptics';
import {
  formatCurrency,
  formatCurrencyInput,
  parsePastedAmountInput,
  extractPastedSubstring,
} from '../../utils/formatters';
import {
  formatExpressionDisplay,
  evaluateMathExpression,
  hasMathOperator,
  sanitizeExpressionForCurrency,
  formattedToRawCursor,
  rawToFormattedCursor,
  calculateNextExpressionWithCursor,
} from '../../utils/calculator';
import { ModalHeader } from '../ModalHeader';
import { BottomSheetModal } from '../BottomSheetModal';

export interface AmountValidationState {
  blocked?: boolean;
  message?: string;
}

export interface AmountInputModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  initialAmount?: string;
  /** Change this key while open to intentionally re-seed `initialAmount` (e.g. toggling adjustment mode). */
  resetKey?: string | number;
  /** Optional control rendered between the modal header and the hero amount stage. */
  headerAccessory?: React.ReactNode;
  /** Optional live status/delta line rendered under the hero amount when no math operator is active. */
  renderLiveMeta?: (numericVal: number, isValid: boolean) => React.ReactNode;
  /** Optional inline accessory rendered between the keypad/presets and the primary action row (e.g. inline toggle). */
  renderFooterAccessory?: (numericVal: number, isValid: boolean) => React.ReactNode;
  /** Optional domain validator to disable confirm and surface an inline error before submit. */
  validateAmount?: (numericVal: number) => AmountValidationState | null;
  /** Custom primary CTA label (string or dynamic callback receiving the evaluated numeric value). */
  confirmLabel?: string | ((numericVal: number, isValid: boolean) => string);
  /** Optional custom unit/currency prefix (e.g. 'SGD', 'JPY', or 'Rp' for fractional FX rates). */
  prefixLabel?: string;
  /** Masks repeated currency amounts in the CTA when privacy mode is active. */
  privacyMode?: boolean;
  currency: CurrencyType;
  maxDigits?: number;
  /** Allow confirming a zero amount (budget / remove flows). Defaults to false. */
  allowZero?: boolean;
  onConfirm: (formattedStr: string, numericVal: number) => void | Promise<void>;
  onClose: () => void;
}

export const AmountInputModal: React.FC<AmountInputModalProps> = ({
  visible,
  title = 'Set Amount',
  subtitle,
  initialAmount = '',
  resetKey,
  headerAccessory,
  renderLiveMeta,
  renderFooterAccessory,
  validateAmount,
  confirmLabel,
  prefixLabel,
  privacyMode = false,
  currency,
  maxDigits = currency === 'IDR' ? 13 : 9,
  allowZero = false,
  onConfirm,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [rawExpr, setRawExpr] = useState<string>('0');
  const rawExprRef = useRef<string>('0');
  const [saving, setSaving] = useState<boolean>(false);
  // One-shot programmatic selection only (never echoed back during native user cursor drags)
  const [programmaticSelection, setProgrammaticSelection] = useState<
    { start: number; end: number } | undefined
  >(undefined);
  const programmaticSelectionRef = useRef<{ start: number; end: number } | undefined>(undefined);
  const selectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const commitExpressionState = (nextRaw: string, nextCursorPos?: number, forceCursor = false) => {
    rawExprRef.current = nextRaw;
    setRawExpr(nextRaw);
    const nextFormatted =
      nextRaw !== '0' ? formatExpressionDisplay(nextRaw, currency) : '';
    const pos =
      nextCursorPos !== undefined
        ? Math.min(Math.max(0, nextCursorPos), nextFormatted.length)
        : nextFormatted.length;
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

  useSyncOnChange([visible, resetKey], () => {
    if (visible) {
      let nextRaw = '0';
      if (initialAmount) {
        const parsed = parsePastedAmountInput(initialAmount, currency, maxDigits);
        nextRaw = parsed && parsed !== '0' ? parsed : '0';
      }
      setRawExpr(nextRaw);
      setProgrammaticSelection(undefined);
    }
  });

  useEffect(() => {
    rawExprRef.current = rawExpr;
  }, [rawExpr]);

  useEffect(() => {
    if (!visible) return;
    let nextRaw = '0';
    if (initialAmount) {
      const parsed = parsePastedAmountInput(initialAmount, currency, maxDigits);
      nextRaw = parsed && parsed !== '0' ? parsed : '0';
    }
    rawExprRef.current = nextRaw;
    const nextFormatted =
      nextRaw !== '0' ? formatExpressionDisplay(nextRaw, currency) : '';
    const initialPos = nextFormatted.length;
    selectionRef.current = { start: initialPos, end: initialPos };
    programmaticSelectionRef.current = undefined;
  }, [visible, resetKey, initialAmount, currency, maxDigits]);

  const formattedExpr = useMemo(() => {
    return formatExpressionDisplay(rawExpr, currency);
  }, [rawExpr, currency]);

  const displayFormatted = rawExpr === '0' ? '' : formattedExpr;

  const hasOperator = useMemo(() => {
    return hasMathOperator(rawExpr);
  }, [rawExpr]);

  const numericValue = useMemo(() => {
    if (rawExpr === '0') return 0;
    return evaluateMathExpression(rawExpr, currency, maxDigits);
  }, [rawExpr, currency, maxDigits]);

  const isDivideByZero = Number.isNaN(numericValue);
  // Division by zero and negative totals are never valid; zero is invalid unless allowZero is true
  const baseBlocked = isDivideByZero || numericValue < 0 || (!allowZero && numericValue <= 0);
  const customValidation = !baseBlocked && validateAmount ? validateAmount(numericValue) : null;
  const zeroBlocked = baseBlocked || Boolean(customValidation?.blocked);
  const isValidAmount = !baseBlocked && !customValidation?.blocked;

  const handleSelectionChange = (e: TextInputSelectionChangeEvent) => {
    const sel = e.nativeEvent.selection;
    selectionRef.current = sel;
    // Release programmatic cursor lock immediately so native dragging never fights JS state
    if (programmaticSelectionRef.current !== undefined) {
      programmaticSelectionRef.current = undefined;
      setProgrammaticSelection(undefined);
    }
  };

  const handleKeyPress = (key: string) => {
    // Read synchronous ref so rapid burst taps never drop digits between React commits
    const currentRaw = rawExprRef.current;
    const currentFormatted =
      currentRaw !== '0' ? formatExpressionDisplay(currentRaw, currency) : '';
    const curLen = currentFormatted.length;
    const sel = {
      start: Math.min(Math.max(0, selectionRef.current.start), curLen),
      end: Math.min(Math.max(0, selectionRef.current.end), curLen),
    };

    const rawCursor = formattedToRawCursor(
      currentFormatted || '0',
      currentRaw,
      sel.start,
      currency
    );

    let nextExpr: string;
    let nextRawCursor: number;

    if (sel.start !== sel.end) {
      const rawEnd = formattedToRawCursor(
        currentFormatted || '0',
        currentRaw,
        sel.end,
        currency
      );
      const minRaw = Math.min(rawCursor, rawEnd);
      const maxRaw = Math.max(rawCursor, rawEnd);
      const afterRangeDelete = sanitizeExpressionForCurrency(
        currentRaw.slice(0, minRaw) + currentRaw.slice(maxRaw),
        currency,
        maxDigits
      );
      if (key === '⌫') {
        // Backspace on a selected range deletes ONLY the selected range
        nextExpr = afterRangeDelete;
        nextRawCursor =
          afterRangeDelete === '0' && minRaw === 0
            ? 1
            : Math.min(minRaw, afterRangeDelete.length);
      } else {
        const computed = calculateNextExpressionWithCursor(
          afterRangeDelete,
          key,
          currency,
          Math.min(minRaw, afterRangeDelete.length),
          maxDigits
        );
        nextExpr = computed.nextExpr;
        nextRawCursor = computed.nextRawCursor;
      }
    } else {
      const computed = calculateNextExpressionWithCursor(
        currentRaw,
        key,
        currency,
        rawCursor,
        maxDigits
      );
      nextExpr = computed.nextExpr;
      nextRawCursor = computed.nextRawCursor;
    }

    if (nextExpr === currentRaw && nextRawCursor === rawCursor && sel.start === sel.end) {
      return;
    }

    AppHaptics.selection();
    const nextFormatted = nextExpr !== '0' ? formatExpressionDisplay(nextExpr, currency) : '';
    const nextFormattedPos =
      nextExpr === '0'
        ? 0
        : rawToFormattedCursor(
            nextFormatted,
            nextExpr,
            nextRawCursor,
            currency
          );

    // Only force programmatic selection when editing in the middle (or clearing a range),
    // keeping native cursor smoothly at the end for regular append typing with zero jitter
    const shouldForceCursor = nextFormattedPos < nextFormatted.length || sel.start !== sel.end;
    commitExpressionState(nextExpr, nextFormattedPos, shouldForceCursor);
  };

  const handleChangeText = (nextText: string) => {
    const currentRaw = rawExprRef.current;
    const currentDisplay =
      currentRaw !== '0' ? formatExpressionDisplay(currentRaw, currency) : '';
    if (nextText === currentDisplay) return;

    const inserted = extractPastedSubstring(
      currentDisplay,
      nextText,
      selectionRef.current
    );

    if (
      inserted.length === 1 &&
      /^[0-9.+\-×÷*/]$/.test(inserted) &&
      nextText.length === currentDisplay.length + 1
    ) {
      const mappedKey = inserted === '*' ? '×' : inserted === '/' ? '÷' : inserted;
      handleKeyPress(mappedKey);
      return;
    }

    const sourceText = inserted.length > 0 ? inserted : nextText;
    // If the user pasted a math expression (e.g. "50.000 + 25.000"), evaluate it cleanly
    // instead of stripping operators and concatenating all digits together
    let parsedRaw = '';
    if (/(?:\d|\.\d)\s*[+\-×÷*/]\s*[+\-]?\s*(?:\d|\.\d)/.test(sourceText)) {
      const evaluated = evaluateMathExpression(sourceText, currency, maxDigits);
      if (Number.isFinite(evaluated) && evaluated > 0) {
        parsedRaw = String(evaluated);
      }
    } else {
      parsedRaw = parsePastedAmountInput(sourceText, currency, maxDigits);
    }
    if (inserted.length > 0 && !parsedRaw && !/0/.test(sourceText)) {
      return;
    }

    AppHaptics.selection();
    const nextRaw = parsedRaw && parsedRaw !== '0' ? parsedRaw : '0';
    commitExpressionState(nextRaw, undefined, false);
    // Blur native TextInput after paste so selection handles/toolbar dismiss cleanly without cursor jump
    inputRef.current?.blur();
  };

  const handleClear = () => {
    if (rawExprRef.current === '0') return;
    AppHaptics.light();
    commitExpressionState('0', 0, false);
  };

  const handleQuickAdd = (addVal: number) => {
    AppHaptics.selection();
    // Add to the evaluated numeric value so USD cents and active expressions resolve cleanly
    const currentRaw = rawExprRef.current;
    const currentNumeric =
      currentRaw === '0' ? 0 : evaluateMathExpression(currentRaw, currency, maxDigits);
    const cap = currency === 'USD' ? Math.pow(10, maxDigits) - 0.01 : Math.pow(10, maxDigits) - 1;
    const baseVal = Number.isFinite(currentNumeric) ? Math.max(0, currentNumeric) : 0;
    const sum = Math.min(baseVal + addVal, cap);
    const rounded = currency === 'USD' ? Math.round(sum * 100) / 100 : Math.round(sum);
    const nextRaw = rounded > 0 ? String(rounded) : '0';
    commitExpressionState(nextRaw, undefined, false);
  };

  const handlePrefixPress = () => {
    AppHaptics.selection();
    inputRef.current?.focus();
    const startSel = { start: 0, end: 0 };
    selectionRef.current = startSel;
    programmaticSelectionRef.current = startSel;
    setProgrammaticSelection(startSel);
  };

  const handleHeroStagePress = () => {
    inputRef.current?.focus();
  };

  const handleConfirm = async () => {
    if (saving || zeroBlocked) return;
    AppHaptics.light();
    setSaving(true);
    try {
      const finalNumeric = Math.max(0, numericValue);
      const finalFormatted =
        finalNumeric > 0
          ? formatCurrencyInput(String(finalNumeric), currency, maxDigits)
          : '';
      await onConfirm(finalFormatted, finalNumeric);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const resolvedPrefix = prefixLabel ?? (currency === 'IDR' ? 'Rp' : '$');

  const formatAmountPreview = (val: number): string => {
    if (prefixLabel === undefined) {
      return formatCurrency(val, currency, false);
    }
    const cleanNum =
      currency === 'USD'
        ? (Math.round(val * 100) / 100).toLocaleString('en-US', {
            minimumFractionDigits: Number.isInteger(val) ? 0 : 2,
            maximumFractionDigits: 2,
          })
        : Math.round(val).toLocaleString('id-ID');
    return `${resolvedPrefix} ${cleanNum}`;
  };

  const presets = useMemo(() => {
    if (currency === 'IDR') {
      return [
        { label: '+100K', amount: 100000 },
        { label: '+500K', amount: 500000 },
        { label: '+1M', amount: 1000000 },
        { label: '+5M', amount: 5000000 },
      ];
    }
    const unitPrefix = prefixLabel !== undefined ? '' : '$';
    return [
      { label: `+${unitPrefix}10`, amount: 10 },
      { label: `+${unitPrefix}50`, amount: 50 },
      { label: `+${unitPrefix}100`, amount: 100 },
      { label: `+${unitPrefix}500`, amount: 500 },
    ];
  }, [currency, prefixLabel]);

  const inputFontSize =
    displayFormatted.length > 20
      ? 22
      : displayFormatted.length > 14
      ? 28
      : 36;

  const resolvedConfirmLabel = useMemo(() => {
    if (typeof confirmLabel === 'function') {
      return confirmLabel(numericValue, isValidAmount);
    }
    if (confirmLabel) return confirmLabel;
    if (!zeroBlocked && Number.isFinite(numericValue) && numericValue > 0 && !privacyMode) {
      return `Apply ${formatAmountPreview(numericValue)}`;
    }
    if (!zeroBlocked && allowZero && numericValue === 0) {
      return `Apply ${formatAmountPreview(0)}`;
    }
    return 'Apply';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmLabel, numericValue, isValidAmount, zeroBlocked, privacyMode, currency, allowZero, prefixLabel, resolvedPrefix]);

  const errorBannerText = isDivideByZero
    ? 'Cannot divide by zero.'
    : numericValue < 0
      ? 'Total amount cannot be negative.'
      : customValidation?.message
        ? customValidation.message
        : !allowZero && rawExpr !== '0' && numericValue <= 0
          ? 'Enter an amount greater than zero.'
          : null;

  const liveMetaNode = !hasOperator && renderLiveMeta ? renderLiveMeta(numericValue, isValidAmount) : null;
  const footerAccessoryNode = renderFooterAccessory
    ? renderFooterAccessory(numericValue, isValidAmount)
    : null;

  const keyHitSlop = { top: 4, bottom: 4, left: 4, right: 4 };
  const keyRetention = { top: 16, bottom: 16, left: 16, right: 16 };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader
        title={title}
        subtitle={subtitle}
        onClose={onClose}
      />

      {/* Scrollable top zone ONLY for header accessories, hero amount & inline toggles */}
      <ScrollView
        style={styles.topScroll}
        bounces={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.topScrollContent}
      >
        {headerAccessory ? headerAccessory : null}

        {/* Fixed-Bounds Frameless Hero Display (flex:1 input never shifts on cursor move) */}
        <Pressable
          style={styles.heroStage}
          onPress={handleHeroStagePress}
          accessible={false}
        >
          <View style={styles.heroInputRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handlePrefixPress}
              style={styles.prefixTouch}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
            >
              <Text
                style={[
                  styles.currencyPrefix,
                  (isDivideByZero || numericValue < 0 || Boolean(customValidation?.blocked && customValidation?.message)) &&
                    styles.currencyPrefixError,
                ]}
              >
                {resolvedPrefix}
              </Text>
            </TouchableOpacity>

            <TextInput
              ref={inputRef}
              style={[
                styles.heroTextInput,
                { fontSize: inputFontSize, lineHeight: Math.round(inputFontSize * 1.18) },
                (isDivideByZero || numericValue < 0 || Boolean(customValidation?.blocked && customValidation?.message)) &&
                  styles.heroTextInputError,
              ]}
              showSoftInputOnFocus={false}
              contextMenuHidden={false}
              selectTextOnFocus={false}
              value={displayFormatted}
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
              scrollEnabled={displayFormatted.length > 15}
            />
          </View>

          {/* Fixed-height Sub-Hero Status Slot (Live Math Result, Live Delta, or Error) */}
          <View style={styles.subHeroSlot}>
            {hasOperator ? (
              <TouchableOpacity
                style={styles.liveMathTouch}
                onPress={() => handleKeyPress('=')}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel="Evaluate math expression"
              >
                <Text
                  style={[
                    styles.liveMathText,
                    (isDivideByZero || numericValue < 0) && styles.liveMathError,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  {isDivideByZero
                    ? 'Cannot divide by 0'
                    : `= ${formatAmountPreview(numericValue)}`}
                </Text>
              </TouchableOpacity>
            ) : errorBannerText ? (
              <Text style={styles.inlineErrorText} numberOfLines={1}>
                {errorBannerText}
              </Text>
            ) : liveMetaNode ? (
              liveMetaNode
            ) : rawExpr !== '0' ? (
              <TouchableOpacity
                onPress={handleClear}
                activeOpacity={0.65}
                hitSlop={{ top: 8, bottom: 8, left: 14, right: 14 }}
                accessibilityRole="button"
                accessibilityLabel="Clear amount"
              >
                <Text style={styles.clearSubtleLink}>Clear</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </Pressable>

        {footerAccessoryNode ? (
          <View style={styles.footerAccessoryWrap}>{footerAccessoryNode}</View>
        ) : null}
      </ScrollView>

      {/* Fixed Non-Scrollable Keypad Dock (0ms Pressable response, zero ScrollView touch delay) */}
      <View
        style={[
          styles.keypadDock,
          { paddingBottom: Math.max(insets.bottom, 14) + 6 },
        ]}
      >
        {/* Light Quick-Add Preset Strip (Flat Tonal, Instant Touch) */}
        <View style={styles.presetsRow}>
          {presets.map((p) => (
            <Pressable
              key={p.label}
              style={({ pressed }) => [
                styles.presetChip,
                pressed && styles.presetChipPressed,
              ]}
              onPressIn={() => handleQuickAdd(p.amount)}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel={`Add ${p.label}`}
            >
              <Text style={styles.presetChipText}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.keypadDivider} />

        {/* Modern Borderless 4x4 Numeric & Operator Keypad (MD3 >=48dp / HIG >=44pt, instant onPressIn) */}
        <View style={styles.keypadGrid}>
          {/* Row 1 */}
          <View style={styles.keypadRow}>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('1')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="1"
            >
              <Text style={styles.keypadDigit}>1</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('2')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="2"
            >
              <Text style={styles.keypadDigit}>2</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('3')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="3"
            >
              <Text style={styles.keypadDigit}>3</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.opKey, pressed && styles.opKeyPressed]}
              onPressIn={() => handleKeyPress('÷')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="Divide"
            >
              <Text style={styles.opText}>÷</Text>
            </Pressable>
          </View>

          {/* Row 2 */}
          <View style={styles.keypadRow}>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('4')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="4"
            >
              <Text style={styles.keypadDigit}>4</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('5')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="5"
            >
              <Text style={styles.keypadDigit}>5</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('6')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="6"
            >
              <Text style={styles.keypadDigit}>6</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.opKey, pressed && styles.opKeyPressed]}
              onPressIn={() => handleKeyPress('×')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="Multiply"
            >
              <Text style={styles.opText}>×</Text>
            </Pressable>
          </View>

          {/* Row 3 */}
          <View style={styles.keypadRow}>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('7')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="7"
            >
              <Text style={styles.keypadDigit}>7</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('8')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="8"
            >
              <Text style={styles.keypadDigit}>8</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('9')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="9"
            >
              <Text style={styles.keypadDigit}>9</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.opKey, pressed && styles.opKeyPressed]}
              onPressIn={() => handleKeyPress('-')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="Subtract"
            >
              <Text style={styles.opText}>−</Text>
            </Pressable>
          </View>

          {/* Row 4 */}
          <View style={styles.keypadRow}>
            {currency === 'IDR' ? (
              <Pressable
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress('000')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Triple zero"
              >
                <Text style={styles.keypadThousand}>000</Text>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
                onPressIn={() => handleKeyPress('.')}
                unstable_pressDelay={0}
                hitSlop={keyHitSlop}
                pressRetentionOffset={keyRetention}
                accessibilityRole="button"
                accessibilityLabel="Decimal point"
              >
                <Text style={styles.keypadDigit}>.</Text>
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
            <Pressable
              style={({ pressed }) => [styles.digitKey, pressed && styles.digitKeyPressed]}
              onPressIn={() => handleKeyPress('⌫')}
              onLongPress={handleClear}
              delayLongPress={360}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="Delete, long press to clear"
            >
              <Delete size={21} color={Palette.ink} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.opKey, pressed && styles.opKeyPressed]}
              onPressIn={() => handleKeyPress('+')}
              unstable_pressDelay={0}
              hitSlop={keyHitSlop}
              pressRetentionOffset={keyRetention}
              accessibilityRole="button"
              accessibilityLabel="Add"
            >
              <Text style={styles.opText}>+</Text>
            </Pressable>
          </View>
        </View>

        {/* Unified Bottom Action Bar: Clear (C) + Permanent Equals (=) + Dynamic Primary CTA */}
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
            accessibilityLabel="Clear amount"
          >
            <Text style={styles.clearActionText}>C</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [
              styles.equalActionKey,
              hasOperator && styles.equalActionKeyActive,
              pressed && (hasOperator ? styles.equalActionKeyActivePressed : styles.opKeyPressed),
            ]}
            onPressIn={() => handleKeyPress('=')}
            unstable_pressDelay={0}
            hitSlop={keyHitSlop}
            pressRetentionOffset={keyRetention}
            accessibilityRole="button"
            accessibilityLabel="Calculate result"
          >
            <Text
              style={[
                styles.equalActionText,
                hasOperator && styles.equalActionTextActive,
              ]}
            >
              =
            </Text>
          </Pressable>

          <TouchableOpacity
            style={[
              styles.confirmBtn,
              (saving || zeroBlocked) && styles.confirmBtnDisabled,
            ]}
            onPress={handleConfirm}
            disabled={saving || zeroBlocked}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={resolvedConfirmLabel}
            accessibilityState={{ disabled: saving || zeroBlocked, busy: saving }}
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
                  (saving || zeroBlocked) && styles.confirmBtnTextDisabled,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {resolvedConfirmLabel}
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
  keypadDock: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },

  /* ── Fixed-Bounds Frameless Hero Stage ────────────────────────────────── */
  heroStage: {
    width: '100%',
    paddingTop: 8,
    paddingBottom: 10,
  },
  heroInputRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  prefixTouch: {
    paddingVertical: 4,
    paddingRight: 8,
    justifyContent: 'center',
  },
  currencyPrefix: {
    ...Typography.mono,
    fontSize: 20,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  currencyPrefixError: {
    color: Palette.error,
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
  subHeroSlot: {
    minHeight: 22,
    justifyContent: 'center',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  liveMathTouch: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: Palette.tintExpense,
  },
  liveMathText: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.primary,
  },
  liveMathError: {
    color: Palette.error,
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

  /* ── Flat Quick Preset Strip ──────────────────────────────────────────── */
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  presetChip: {
    flex: 1,
    height: 36,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipPressed: {
    backgroundColor: Palette.surfaceCreamStrong,
  },
  presetChipText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.bodyStrong,
  },
  footerAccessoryWrap: {
    marginBottom: 10,
  },
  keypadDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginBottom: 8,
  },

  /* ── Borderless Flat Keypad (MD3 >=48dp) ──────────────────────────────── */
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
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  digitKeyPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.06)',
  },
  opKey: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.tintExpense,
  },
  opKeyPressed: {
    backgroundColor: '#F3DDD4',
  },
  opText: {
    ...Typography.body,
    fontSize: 22,
    fontWeight: '600',
    color: Palette.primary,
    includeFontPadding: false,
  },
  keypadDigit: {
    ...Typography.body,
    fontSize: 24,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  keypadThousand: {
    ...Typography.mono,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },

  /* ── Unified Action Bar: [ C ] [ = ] [ Apply ... ] ────────────────────── */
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
  equalActionKey: {
    width: 60,
    height: 52,
    borderRadius: 14,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  equalActionKeyActive: {
    backgroundColor: Palette.ink,
  },
  equalActionKeyActivePressed: {
    backgroundColor: Palette.bodyStrong,
  },
  equalActionText: {
    ...Typography.body,
    fontSize: 24,
    fontWeight: '700',
    color: Palette.primary,
    includeFontPadding: false,
  },
  equalActionTextActive: {
    color: Palette.white,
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
