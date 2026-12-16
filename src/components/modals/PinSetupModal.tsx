import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Delete } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { BottomSheetModal } from '../BottomSheetModal';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { getLockoutState, setPin, verifyPinDetailed } from '../../services/authService';

export type PinModalMode = 'setup' | 'change' | 'verify';

interface PinSetupModalProps {
  visible: boolean;
  isChanging?: boolean;
  mode?: PinModalMode;
  hasExistingPin?: boolean;
  title?: string;
  subtitle?: string;
  onSuccess: () => void | Promise<void>;
  onClose: () => void;
}

type Step = 'verify_old' | 'enter_new' | 'confirm_new';

export const PinSetupModal: React.FC<PinSetupModalProps> = ({
  visible,
  isChanging = false,
  mode,
  hasExistingPin = false,
  title,
  subtitle,
  onSuccess,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const resolvedMode: PinModalMode = mode ?? (isChanging ? 'change' : 'setup');
  const needsVerifyFirst = resolvedMode === 'verify' || resolvedMode === 'change' || hasExistingPin;

  const [step, setStep] = useState<Step>(needsVerifyFirst ? 'verify_old' : 'enter_new');
  const [inputPin, setInputPin] = useState<string>('');
  const [newPinCandidate, setNewPinCandidate] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [lockedUntilMs, setLockedUntilMs] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const isBusyRef = useRef<boolean>(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionIdRef = useRef<number>(0);
  const isOpenRef = useRef<boolean>(visible);

  const isLockedOut = step === 'verify_old' && remainingSec > 0;

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    sessionIdRef.current += 1;
    isOpenRef.current = visible;
    clearResetTimer();
    isBusyRef.current = false;
    return () => {
      sessionIdRef.current += 1;
      isOpenRef.current = false;
      clearResetTimer();
      isBusyRef.current = false;
    };
  }, [visible, resolvedMode, needsVerifyFirst, clearResetTimer]);

  useSyncOnChange([visible, resolvedMode, needsVerifyFirst], () => {
    if (visible) {
      setStep(needsVerifyFirst ? 'verify_old' : 'enter_new');
      setInputPin('');
      setNewPinCandidate('');
      setErrorMessage('');
    } else {
      setLockedUntilMs(0);
      setRemainingSec(0);
    }
  });

  // Load persisted brute-force lockout timer whenever verifying an existing PIN
  useEffect(() => {
    if (!visible || !needsVerifyFirst) return;
    let cancelled = false;
    getLockoutState()
      .then(({ lockedUntilMs: until }) => {
        if (cancelled) return;
        const left = until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
        setLockedUntilMs(left > 0 ? until : 0);
        setRemainingSec(left);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible, needsVerifyFirst]);

  // Live cooldown ticker while locked out
  useEffect(() => {
    if (!visible || lockedUntilMs <= 0) return;
    const timer = setInterval(() => {
      const diffMs = lockedUntilMs - Date.now();
      if (diffMs <= 0) {
        setLockedUntilMs(0);
        setRemainingSec(0);
        setErrorMessage('');
        clearInterval(timer);
      } else {
        setRemainingSec(Math.ceil(diffMs / 1000));
      }
    }, 500);
    return () => clearInterval(timer);
  }, [visible, lockedUntilMs]);

  const triggerShake = useCallback(() => {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -6, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleKeyPress = async (digit: string) => {
    if (isBusyRef.current || isLockedOut || inputPin.length >= 4) return;
    clearResetTimer();
    AppHaptics.light();
    setErrorMessage('');
    const nextPin = inputPin + digit;
    setInputPin(nextPin);

    if (nextPin.length === 4) {
      if (step === 'verify_old') {
        const opSession = sessionIdRef.current;
        isBusyRef.current = true;
        try {
          const res = await verifyPinDetailed(nextPin);
          if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
          if (res.ok) {
            setLockedUntilMs(0);
            setRemainingSec(0);
            setInputPin('');
            if (resolvedMode === 'verify') {
              AppHaptics.success();
              try {
                await Promise.resolve(onSuccess());
              } finally {
                isBusyRef.current = false;
              }
              if (sessionIdRef.current === opSession && isOpenRef.current) {
                onClose();
              }
            } else {
              isBusyRef.current = false;
              AppHaptics.light();
              setStep('enter_new');
            }
          } else {
            AppHaptics.error();
            triggerShake();
            if (res.isLockedOut) {
              setLockedUntilMs(res.lockedUntilMs);
              setRemainingSec(res.remainingSeconds);
              setInputPin('');
              isBusyRef.current = false;
            } else {
              const attemptsLeft = Math.max(0, 5 - res.failedAttempts);
              setErrorMessage(
                attemptsLeft > 0 && res.failedAttempts >= 3
                  ? `Current PIN is incorrect (${attemptsLeft} attempt${attemptsLeft === 1 ? '' : 's'} left)`
                  : 'Current PIN is incorrect'
              );
              resetTimerRef.current = setTimeout(() => {
                resetTimerRef.current = null;
                if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
                setInputPin('');
                isBusyRef.current = false;
              }, 300);
            }
          }
        } catch {
          if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
          AppHaptics.error();
          setErrorMessage('Could not verify PIN. Please try again.');
          setInputPin('');
          isBusyRef.current = false;
        }
      } else if (step === 'enter_new') {
        isBusyRef.current = true;
        AppHaptics.light();
        setNewPinCandidate(nextPin);
        setStep('confirm_new');
        setInputPin('');
        isBusyRef.current = false;
      } else if (step === 'confirm_new') {
        if (nextPin === newPinCandidate) {
          const opSession = sessionIdRef.current;
          isBusyRef.current = true;
          try {
            await setPin(nextPin);
            if (sessionIdRef.current !== opSession || !isOpenRef.current) {
              isBusyRef.current = false;
              return;
            }
            AppHaptics.success();
            await Promise.resolve(onSuccess());
            isBusyRef.current = false;
            if (sessionIdRef.current === opSession && isOpenRef.current) {
              onClose();
            }
          } catch (err: any) {
            if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
            AppHaptics.error();
            triggerShake();
            setErrorMessage(err?.message || 'Could not save PIN. Please try again.');
            resetTimerRef.current = setTimeout(() => {
              resetTimerRef.current = null;
              if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
              setInputPin('');
              isBusyRef.current = false;
            }, 400);
          }
        } else {
          const opSession = sessionIdRef.current;
          isBusyRef.current = true;
          AppHaptics.error();
          triggerShake();
          setErrorMessage('PINs do not match. Try again.');
          resetTimerRef.current = setTimeout(() => {
            resetTimerRef.current = null;
            if (sessionIdRef.current !== opSession || !isOpenRef.current) return;
            setStep('enter_new');
            setInputPin('');
            setNewPinCandidate('');
            isBusyRef.current = false;
          }, 400);
        }
      }
    }
  };

  const handleDelete = () => {
    if (isBusyRef.current || isLockedOut || inputPin.length === 0) return;
    AppHaptics.light();
    setInputPin((prev) => prev.slice(0, -1));
    setErrorMessage('');
  };

  const feedbackText = isLockedOut
    ? `Too many failed attempts. Try again in ${remainingSec}s`
    : errorMessage;

  const getStepTitle = () => {
    if (step === 'verify_old') {
      return resolvedMode === 'verify' ? 'Enter Your PIN' : 'Enter Current PIN';
    }
    if (step === 'enter_new') {
      return resolvedMode === 'change' || hasExistingPin ? 'Enter New PIN' : 'Create 4-Digit PIN';
    }
    return 'Confirm Your PIN';
  };

  const getStepSubtitle = () => {
    if (step === 'verify_old') {
      return resolvedMode === 'verify'
        ? 'Enter your 4-digit security PIN to continue'
        : 'Verify your current security PIN';
    }
    if (step === 'enter_new') return 'Choose a memorable 4-digit code';
    return 'Re-enter your new PIN to confirm';
  };

  const headerTitle =
    title ||
    (resolvedMode === 'verify'
      ? 'Verify PIN'
      : resolvedMode === 'change'
      ? 'Change PIN'
      : 'Set Up PIN');

  const headerSubtitle =
    subtitle || (resolvedMode === 'verify' ? 'Confirm identity to continue' : 'App security lock');

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
      presentation="push"
    >
      <View style={styles.container}>
        <ModalHeader
          title={headerTitle}
          subtitle={headerSubtitle}
          onClose={onClose}
          leadingIcon="back"
        />

        <View style={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) + 12 }]}>
          <Text style={styles.stepTitle}>{getStepTitle()}</Text>
          <Text style={styles.stepSubtitle}>{getStepSubtitle()}</Text>

          {/* Dots Indicator */}
          <Animated.View style={[styles.dotsRow, { transform: [{ translateX: shakeAnim }] }]}>
            {[0, 1, 2, 3].map((index) => {
              const isFilled = inputPin.length > index;
              const isError = Boolean(feedbackText);
              return (
                <View
                  key={index}
                  style={[
                    styles.dot,
                    isFilled && styles.dotFilled,
                    isError && styles.dotError,
                  ]}
                />
              );
            })}
          </Animated.View>

          {/* Message Area */}
          <View style={styles.messageBox}>
            {Boolean(feedbackText) && <Text style={styles.errorText}>{feedbackText}</Text>}
          </View>

          {/* Keypad */}
          <View style={styles.keypad}>
            <View style={styles.keyRow}>
              {['1', '2', '3'].map((num) => (
                <TouchableOpacity
                  key={num}
                  style={[styles.keyBtn, isLockedOut && styles.keyBtnDisabled]}
                  onPress={() => handleKeyPress(num)}
                  activeOpacity={0.65}
                  disabled={isLockedOut}
                >
                  <Text style={styles.keyText}>{num}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.keyRow}>
              {['4', '5', '6'].map((num) => (
                <TouchableOpacity
                  key={num}
                  style={[styles.keyBtn, isLockedOut && styles.keyBtnDisabled]}
                  onPress={() => handleKeyPress(num)}
                  activeOpacity={0.65}
                  disabled={isLockedOut}
                >
                  <Text style={styles.keyText}>{num}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.keyRow}>
              {['7', '8', '9'].map((num) => (
                <TouchableOpacity
                  key={num}
                  style={[styles.keyBtn, isLockedOut && styles.keyBtnDisabled]}
                  onPress={() => handleKeyPress(num)}
                  activeOpacity={0.65}
                  disabled={isLockedOut}
                >
                  <Text style={styles.keyText}>{num}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.keyRow}>
              <View style={styles.keyBtnEmpty} />
              <TouchableOpacity
                style={[styles.keyBtn, isLockedOut && styles.keyBtnDisabled]}
                onPress={() => handleKeyPress('0')}
                activeOpacity={0.65}
                disabled={isLockedOut}
              >
                <Text style={styles.keyText}>0</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.keyBtn, styles.actionKeyBtn, isLockedOut && styles.keyBtnDisabled]}
                onPress={handleDelete}
                activeOpacity={0.65}
                disabled={isLockedOut || inputPin.length === 0}
              >
                <Delete size={22} color={inputPin.length > 0 && !isLockedOut ? Palette.ink : Palette.mutedSoft} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 32,
  },
  stepTitle: {
    ...Typography.subheading,
    color: Palette.ink,
    marginTop: 12,
    marginBottom: 4,
  },
  stepSubtitle: {
    ...Typography.caption,
    color: Palette.muted,
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 16,
    gap: 16,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  dotError: {
    backgroundColor: Palette.error,
    borderColor: Palette.error,
  },
  messageBox: {
    minHeight: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    ...Typography.caption,
    color: Palette.error,
    fontWeight: '600',
    textAlign: 'center',
  },
  keypad: {
    width: '100%',
    maxWidth: 300,
    gap: 12,
  },
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  keyBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyBtnDisabled: {
    opacity: 0.4,
  },
  actionKeyBtn: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  keyBtnEmpty: {
    width: 66,
    height: 66,
  },
  keyText: {
    fontSize: 22,
    fontWeight: '600',
    color: Palette.ink,
  },
});
