import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
  Platform,
  Animated,
  Easing,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Download,
  Trash2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ShieldCheck,
  Undo2,
  DollarSign,
  RefreshCw,
  Lock,
  KeyRound,
  ExternalLink,
  CalendarDays,
  Minus,
  Plus,
  FlaskConical,
  ChevronRight,
  ChevronDown,
  Fingerprint,
  Mail,
  HardDrive,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AppHaptics } from '../../utils/haptics';
import { BillingCycleConfig } from '../../types';
import {
  DEFAULT_BILLING_CYCLE,
  getCurrentPeriodKey,
  formatCycleRangeShort,
} from '../../utils/billingCycle';
import { buildDevDummyBackupJson } from '../../utils/devDummyData';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { BottomSheetModal } from '../BottomSheetModal';
import { CustomAlertModal } from '../CustomAlertModal';
import {
  ScalePressable,
  StaggeredReveal,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { saveTextFileDirectly, pickBackupFile } from '../../utils/fileStorage';
import { getTodayDateStr } from '../../utils/formatters';
import { toUserFriendlyErrorMessage } from '../../utils/errorHandling';
import { BiometricType } from '../../services/authService';
import {
  getAutoBackupStatus,
  pickAndConfigureAutoBackupFolder,
  runAutoBackupNow,
  setAutoBackupEnabled,
  type AutoBackupStatus,
} from '../../services/autoBackupService';

function formatAutoBackupTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (isSameDay) return `Today, ${hh}:${mm}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

const PRIVACY_POLICY_URL = (process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL || '').trim();
const HAS_VALID_PRIVACY_URL = /^https:\/\/.+/i.test(PRIVACY_POLICY_URL);
const SUPPORT_EMAIL = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '').trim();

interface SettingsModalProps {
  visible: boolean;
  onExportBackup: () => Promise<string>;
  onExportCSV?: () => Promise<string>;
  onExportStatementPdf?: () => Promise<string>;
  onImportBackup: (jsonString: string) => Promise<void>;
  onWipeAllData: () => Promise<boolean | void>;
  canUndoRestore?: boolean;
  undoRestoreReason?: 'restore' | 'wipe';
  onUndoRestore?: () => Promise<void>;
  exchangeRate?: number;
  exchangeRateInfo?: {
    rate: number;
    lastUpdated: string;
    isLive: boolean;
    fromCache: boolean;
  };
  onRefreshExchangeRate?: () => Promise<any>;
  isLockEnabled?: boolean;
  isBiometricsEnabled?: boolean;
  biometricType?: BiometricType;
  onToggleLock?: () => void;
  onChangePin?: () => void;
  onToggleBiometrics?: () => void;
  billingCycle?: BillingCycleConfig;
  onChangeBillingCycle?: (config: BillingCycleConfig) => void | Promise<void>;
  appVersion?: string;
  onClose: () => void;
}

const ToggleSwitch: React.FC<{ value: boolean }> = ({ value }) => {
  const [anim] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: value ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [value, anim]);

  const trackBg = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [Palette.hairline, Palette.primary],
  });

  const thumbTranslateX = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 18],
  });

  return (
    <Animated.View style={[styles.switchTrack, { backgroundColor: trackBg }]}>
      <Animated.View
        style={[
          styles.switchThumb,
          { transform: [{ translateX: thumbTranslateX }] },
        ]}
      />
    </Animated.View>
  );
};

interface PrivacySection {
  id: string;
  heading: string;
  items: {
    key: string;
    title: string;
    body: string;
  }[];
}

const PRIVACY_SECTIONS: PrivacySection[] = [
  {
    id: 'local',
    heading: 'Stored on This Device',
    items: [
      {
        key: 'records',
        title: 'Financial records & local safety net',
        body: 'Accounts, pockets, budgets, transactions, and saved receipt photos are stored exclusively on your device. If you wipe data, a local recovery snapshot stays available under "Undo Last Wipe" until replaced or uninstalled.',
      },
      {
        key: 'autobackup',
        title: 'Optional daily auto-backup',
        body: 'When enabled on Android, REKA writes rolling backup files (latest and previous) directly into the local folder you choose via Android storage permissions. Files never touch REKA servers.',
      },
      {
        key: 'nfc',
        title: 'NFC e-money check (read-only)',
        body: 'Scanning a contactless e-money card reads its public balance and card number locally on your device without sending card data anywhere or modifying your REKA accounts.',
      },
      {
        key: 'lock',
        title: 'App Lock & PIN',
        body: 'Your passcode is protected in your device’s secure keychain and is never included in exported backup files.',
      },
    ],
  },
  {
    id: 'network',
    heading: 'When Data Leaves Your Device',
    items: [
      {
        key: 'ai',
        title: 'Receipt & statement scanning (optional)',
        body: 'Only when you scan a receipt or import a statement is that selected file sent over an encrypted HTTPS connection to Google Gemini solely to extract transaction details. Manual entry remains completely offline.',
      },
      {
        key: 'fx',
        title: 'Exchange rate updates',
        body: 'REKA fetches public exchange rates for Portfolio foreign currencies and USD investment conversions. No personal, account, or device information is sent.',
      },
    ],
  },
  {
    id: 'responsibility',
    heading: 'Good to Know',
    items: [
      {
        key: 'exports',
        title: 'Exported files are not encrypted',
        body: 'JSON backups, CSV ledgers, and PDF statements are saved as standard readable files. Keep them in a private folder you trust.',
      },
      {
        key: 'analytics',
        title: 'Informational estimates only',
        body: 'Spending insights, cash-flow metrics, and health scores are intended for personal tracking and do not constitute financial, tax, or legal advice.',
      },
    ],
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  onExportBackup,
  onExportCSV,
  onExportStatementPdf,
  onImportBackup,
  onWipeAllData,
  canUndoRestore = false,
  undoRestoreReason = 'restore',
  onUndoRestore,
  exchangeRate = 16000,
  exchangeRateInfo,
  onRefreshExchangeRate,
  isLockEnabled = false,
  isBiometricsEnabled = true,
  biometricType = 'None',
  onToggleLock,
  onChangePin,
  onToggleBiometrics,
  billingCycle = DEFAULT_BILLING_CYCLE,
  onChangeBillingCycle,
  appVersion = '1.0.0',
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportingCSV, setExportingCSV] = useState<boolean>(false);
  const [exportingPDF, setExportingPDF] = useState<boolean>(false);
  const [pickingFile, setPickingFile] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [seedingDummy, setSeedingDummy] = useState<boolean>(false);
  const [undoing, setUndoing] = useState<boolean>(false);
  const [wiping, setWiping] = useState<boolean>(false);
  const [refreshingRate, setRefreshingRate] = useState<boolean>(false);
  const [cycleExpanded, setCycleExpanded] = useState<boolean>(false);
  const [privacySheetVisible, setPrivacySheetVisible] = useState<boolean>(false);
  const [autoBackupStatus, setAutoBackupStatus] = useState<AutoBackupStatus>({
    supported: Platform.OS === 'android',
    enabled: false,
    directoryUri: '',
    directoryLabel: '',
    lastBackupAt: '',
    lastCheckedAt: '',
    lastStatus: '',
    lastError: '',
  });
  const [autoBackupBusy, setAutoBackupBusy] = useState<boolean>(false);
  const [spinAnim] = useState(() => new Animated.Value(0));
  const [cycleChevronAnim] = useState(() => new Animated.Value(0));
  const spinLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  const isDbBusy =
    importing ||
    pickingFile ||
    undoing ||
    seedingDummy ||
    wiping ||
    exporting ||
    exportingCSV ||
    exportingPDF ||
    autoBackupBusy;

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getAutoBackupStatus()
      .then((st) => {
        if (!cancelled) setAutoBackupStatus(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useSyncOnChange([visible], () => {
    if (!visible) {
      setCycleExpanded(false);
      setPrivacySheetVisible(false);
    }
  });

  useEffect(() => {
    Animated.timing(cycleChevronAnim, {
      toValue: cycleExpanded ? 1 : 0,
      duration: 210,
      easing: Easing.bezier(0.2, 0.85, 0.25, 1),
      useNativeDriver: true,
    }).start();
  }, [cycleExpanded, cycleChevronAnim]);

  useEffect(() => {
    return () => {
      if (spinLoopRef.current) {
        spinLoopRef.current.stop();
        spinLoopRef.current = null;
      }
    };
  }, []);

  const startSpin = () => {
    spinAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    spinLoopRef.current = loop;
    loop.start();
  };

  const stopSpin = () => {
    if (spinLoopRef.current) {
      spinLoopRef.current.stop();
      spinLoopRef.current = null;
    }
    Animated.timing(spinAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  };

  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const handleExportPDF = async () => {
    if (!onExportStatementPdf || isDbBusy) return;
    setExportingPDF(true);
    try {
      await onExportStatementPdf();
      AppHaptics.success();
    } catch (err: any) {
      AppHaptics.error();
      showAlert('PDF Export Notice', toUserFriendlyErrorMessage(err, 'file'), undefined, 'error');
    } finally {
      setExportingPDF(false);
    }
  };

  const handleRefreshLiveRate = async () => {
    if (!onRefreshExchangeRate || refreshingRate) return;
    setRefreshingRate(true);
    startSpin();
    try {
      await onRefreshExchangeRate();
    } finally {
      stopSpin();
      setRefreshingRate(false);
    }
  };

  const reportExportResult = (
    result: { success: boolean; cancelled?: boolean },
    kind: 'backup' | 'ledger',
    filename: string
  ) => {
    const label = kind === 'backup' ? 'Backup' : 'Ledger';
    if (result.cancelled) {
      showAlert('Export Cancelled', 'No file was created.', undefined, 'info');
      return;
    }
    if (!result.success) {
      showAlert(
        'Export Failed',
        `The ${kind === 'backup' ? 'backup' : 'CSV'} file could not be saved to your device.`,
        undefined,
        'error'
      );
      return;
    }

    AppHaptics.success();
    if (Platform.OS === 'ios') {
      showAlert(
        `${label} Ready`,
        `${label} ready — choose where to save it in the share sheet.`,
        undefined,
        'success'
      );
    } else {
      showAlert(
        `${label} Saved`,
        `Your ${kind === 'backup' ? 'backup' : 'CSV'} file "${filename}" has been saved successfully.`,
        undefined,
        'success'
      );
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    Keyboard.dismiss();
    setExporting(true);
    try {
      AppHaptics.light();
      const jsonBackup = await onExportBackup();
      const dateStr = getTodayDateStr();
      const filename = `REKA_backup_${dateStr}.json`;

      const result = await saveTextFileDirectly(filename, jsonBackup, 'application/json');
      reportExportResult(result, 'backup', filename);
    } catch (err: any) {
      AppHaptics.error();
      showAlert('Export Failed', err.message || 'Failed to export backup.', undefined, 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCSV = async () => {
    if (exportingCSV || !onExportCSV) return;
    Keyboard.dismiss();
    setExportingCSV(true);
    try {
      AppHaptics.light();
      const csvData = await onExportCSV();
      const dateStr = getTodayDateStr();
      const filename = `REKA_ledger_${dateStr}.csv`;

      const result = await saveTextFileDirectly(filename, csvData, 'text/csv');
      reportExportResult(result, 'ledger', filename);
    } catch (err: any) {
      AppHaptics.error();
      showAlert('Export Failed', err.message || 'Failed to export CSV ledger.', undefined, 'error');
    } finally {
      setExportingCSV(false);
    }
  };

  const handlePickAndRestore = async () => {
    if (isDbBusy) return;
    Keyboard.dismiss();
    setPickingFile(true);
    let picked: Awaited<ReturnType<typeof pickBackupFile>>;
    try {
      AppHaptics.light();
      picked = await pickBackupFile();
    } catch (err: any) {
      AppHaptics.error();
      showAlert('File Picker Notice', toUserFriendlyErrorMessage(err, 'file'), undefined, 'error');
      return;
    } finally {
      setPickingFile(false);
    }

    if (picked.cancelled || !picked.content) return;

    showAlert(
      'Confirm Data Restore',
      `Restore database from "${picked.filename || 'selected file'}"? All current records will be replaced.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore Now',
          style: 'destructive',
          onPress: async () => {
            setImporting(true);
            try {
              await onImportBackup(picked.content!);
              AppHaptics.success();
              showAlert(
                'Restore Complete',
                'Database has been restored successfully from your backup file.',
                [
                  {
                    text: 'OK',
                    onPress: () => onClose(),
                  },
                ],
                'success'
              );
            } catch (err: any) {
              AppHaptics.error();
              showAlert('Restore Notice', toUserFriendlyErrorMessage(err, 'file'), undefined, 'error');
            } finally {
              setImporting(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  const handleLoadDummyData = () => {
    if (!__DEV__ || isDbBusy) return;
    Keyboard.dismiss();
    showAlert(
      'Load Dummy Test Data',
      'Replace current local data with 6 months of full-unit test data (all 6 account types, pockets, investments, diverse time deposits, foreign currencies, itemized receipts, transfers, loans, routines, budgets, and archived accounts)?\n\nYour previous data is saved automatically so you can use "Undo Last Restore" anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Load Dummy Data',
          onPress: async () => {
            setSeedingDummy(true);
            try {
              const dummyJson = buildDevDummyBackupJson();
              await onImportBackup(dummyJson);
              AppHaptics.success();
              showAlert(
                'Dummy Data Loaded',
                'All-units sample data is ready across Home, Tracker, and Portfolio.',
                [{ text: 'OK', onPress: () => onClose() }],
                'success'
              );
            } catch (err: any) {
              AppHaptics.error();
              showAlert('Error', err?.message || 'Failed to load dummy data.', undefined, 'error');
            } finally {
              setSeedingDummy(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  const handlePickAutoBackupFolder = async () => {
    if (isDbBusy) return;
    Keyboard.dismiss();
    setAutoBackupBusy(true);
    try {
      const res = await pickAndConfigureAutoBackupFolder();
      if (res.status) setAutoBackupStatus(res.status);
      if (res.cancelled) return;
      if (!res.configured) {
        AppHaptics.error();
        showAlert(
          'Auto-Backup Notice',
          res.error || 'Could not configure your backup folder.',
          undefined,
          'error'
        );
        return;
      }
      AppHaptics.success();
      showAlert(
        res.preservedExistingBackup ? 'Auto-Backup Connected' : 'Auto-Backup Active',
        res.preservedExistingBackup
          ? `Connected "${res.status?.directoryLabel || 'selected folder'}". Existing backup files in this folder were kept safe because your current data is empty — daily backups will resume once you restore or add data.`
          : `Daily backups (rolling 2 files) are now saved in "${res.status?.directoryLabel || 'selected folder'}".`,
        undefined,
        'success'
      );
    } finally {
      setAutoBackupBusy(false);
    }
  };

  const handleToggleAutoBackup = async () => {
    if (isDbBusy) return;
    Keyboard.dismiss();
    if (!autoBackupStatus.enabled) {
      if (!autoBackupStatus.directoryUri) {
        await handlePickAutoBackupFolder();
        return;
      }
      setAutoBackupBusy(true);
      try {
        triggerSmoothLayout();
        const next = await setAutoBackupEnabled(true);
        setAutoBackupStatus(next);
        AppHaptics.light();
      } finally {
        setAutoBackupBusy(false);
      }
      return;
    }

    setAutoBackupBusy(true);
    try {
      triggerSmoothLayout();
      const next = await setAutoBackupEnabled(false);
      setAutoBackupStatus(next);
      AppHaptics.light();
    } finally {
      setAutoBackupBusy(false);
    }
  };

  const handleRunAutoBackupNow = async () => {
    if (isDbBusy) return;
    if (!autoBackupStatus.directoryUri) {
      await handlePickAutoBackupFolder();
      return;
    }
    Keyboard.dismiss();
    setAutoBackupBusy(true);
    try {
      const res = await runAutoBackupNow({ force: true, trigger: 'manual' });
      setAutoBackupStatus(res.status);
      if (res.outcome === 'written') {
        AppHaptics.success();
        showAlert(
          'Backup Updated',
          res.rotatedPrevious
            ? `Saved "reka-auto-latest.json" and kept your previous copy in "${res.status.directoryLabel}".`
            : `Saved "reka-auto-latest.json" in "${res.status.directoryLabel}".`,
          undefined,
          'success'
        );
      } else {
        AppHaptics.error();
        showAlert(
          'Auto-Backup Notice',
          res.error || 'Could not update the backup file.',
          undefined,
          'error'
        );
      }
    } finally {
      setAutoBackupBusy(false);
    }
  };

  const isUndoWipe = undoRestoreReason === 'wipe';

  const handleUndoRestore = () => {
    if (!onUndoRestore || isDbBusy) return;
    Keyboard.dismiss();
    showAlert(
      isUndoWipe ? 'Undo Last Wipe' : 'Undo Last Restore',
      isUndoWipe
        ? 'Recover all accounts, pockets, and history from right before your last wipe?'
        : 'Restore the data that existed before your last restore?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isUndoWipe ? 'Recover Data' : 'Undo Restore',
          style: 'destructive',
          onPress: async () => {
            setUndoing(true);
            try {
              await onUndoRestore();
              const nextAutoStatus = await getAutoBackupStatus().catch(() => null);
              if (nextAutoStatus) setAutoBackupStatus(nextAutoStatus);
              AppHaptics.success();
              showAlert(
                isUndoWipe ? 'Data Recovered' : 'Restore Undone',
                isUndoWipe
                  ? 'Your accounts, pockets, and history from before the wipe are back.'
                  : 'The data from before your last restore is back.',
                [
                  {
                    text: 'OK',
                    onPress: () => onClose(),
                  },
                ],
                'success'
              );
            } catch (err: any) {
              AppHaptics.error();
              showAlert(
                isUndoWipe ? 'Recovery Failed' : 'Undo Failed',
                err.message || 'Could not restore the previous snapshot.',
                undefined,
                'error'
              );
            } finally {
              setUndoing(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  const runWipe = async () => {
    if (wiping) return;
    setWiping(true);
    try {
      const result = await onWipeAllData();
      if (result === false) return;
      AppHaptics.heavy();
      showAlert(
        'Database Reset',
        'All data has been cleared. If this was accidental, use "Undo Last Wipe" in Settings to recover it.',
        [
          {
            text: 'OK',
            onPress: () => onClose(),
          },
        ],
        'success'
      );
    } catch (err: any) {
      AppHaptics.error();
      showAlert('Error', err.message || 'Failed to reset database.', undefined, 'error');
    } finally {
      setWiping(false);
    }
  };

  const handleWipeData = () => {
    if (isDbBusy) return;
    Keyboard.dismiss();
    showAlert(
      'Wipe All Data',
      'All accounts, pockets, and transactions will be cleared. A local snapshot will stay available under "Undo Last Wipe", or you can export a portable backup first.',
      [
        {
          text: 'Export Backup First',
          style: 'default',
          onPress: () => {
            void handleExport();
          },
        },
        {
          text: 'Continue to Wipe',
          style: 'destructive',
          onPress: () =>
            showAlert(
              'Confirm Wipe',
              'Clear every account, transaction, and pocket on this device now? Your local auto-backup folder will stay untouched.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Wipe Data',
                  style: 'destructive',
                  onPress: runWipe,
                },
              ],
              'error'
            ),
        },
        { text: 'Cancel', style: 'cancel' },
      ],
      'confirm'
    );
  };

  const handleShowPrivacySummary = () => {
    AppHaptics.light();
    setPrivacySheetVisible(true);
  };

  const handleOpenPrivacyPolicy = async () => {
    if (!HAS_VALID_PRIVACY_URL) return;
    AppHaptics.light();
    try {
      const canOpen = await Linking.canOpenURL(PRIVACY_POLICY_URL);
      if (canOpen) {
        await Linking.openURL(PRIVACY_POLICY_URL);
      } else {
        showAlert('Unavailable', 'Could not open the privacy policy URL on this device.', undefined, 'warning');
      }
    } catch {
      showAlert('Unavailable', 'Could not open the privacy policy URL.', undefined, 'warning');
    }
  };

  const handleOpenSupportEmail = async () => {
    if (!SUPPORT_EMAIL) return;
    AppHaptics.light();
    const mailUrl = `mailto:${encodeURIComponent(SUPPORT_EMAIL)}?subject=${encodeURIComponent(`REKA Support (v${appVersion})`)}`;
    try {
      const canOpen = await Linking.canOpenURL(mailUrl);
      if (canOpen) {
        await Linking.openURL(mailUrl);
      } else {
        showAlert('Contact Support', `Email us at ${SUPPORT_EMAIL}`, undefined, 'info');
      }
    } catch {
      showAlert('Contact Support', `Email us at ${SUPPORT_EMAIL}`, undefined, 'info');
    }
  };

  const hasChangePinRow = isLockEnabled && Boolean(onChangePin);
  const hasBiometricsRow = isLockEnabled && biometricType !== 'None' && Boolean(onToggleBiometrics);
  const hasUndoRow = Boolean(canUndoRestore && onUndoRestore);
  const hasCsvRow = Boolean(onExportCSV);
  const hasPdfRow = Boolean(onExportStatementPdf);

  const cycleSummarySubtitle =
    billingCycle.startDay <= 1
      ? 'Calendar month (1st – end)'
      : formatCycleRangeShort(getCurrentPeriodKey(billingCycle), billingCycle);

  const lockStatusSubtitle = isLockEnabled
    ? isBiometricsEnabled && biometricType !== 'None'
      ? `PIN & ${biometricType}`
      : '4-digit PIN active'
    : 'Off';

  const cycleChevronRotate = cycleChevronAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <>
      <BottomSheetModal
        visible={visible}
        onClose={onClose}
        fullPage={true}
        presentation="push"
      >
      <ModalHeader
        title="Settings"
        onClose={onClose}
        leadingIcon="back"
      />

      <KeyboardSafeContainer extraBottomSpace={Math.max(insets.bottom, 24) + 28}>
        {/* 1. PREFERENCES */}
        <StaggeredReveal visible={visible} index={0}>
          <Text style={styles.groupLabel}>Preferences</Text>
          <View style={styles.groupCard}>
            {onChangeBillingCycle ? (
              <>
                <ScalePressable
                  contentStyle={[styles.rowItem, !cycleExpanded && styles.rowBorder]}
                  scaleTo={0.985}
                  onPress={() => {
                    AppHaptics.selection();
                    triggerSmoothLayout();
                    setCycleExpanded((prev) => !prev);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Configure payday and budget cycle"
                >
                  <View style={[styles.iconTile, { backgroundColor: Palette.tintExpense }]}>
                    <CalendarDays size={16} color={Palette.primary} />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Payday Cycle</Text>
                    <Text style={styles.rowSubtitle} numberOfLines={1}>
                      {cycleSummarySubtitle}
                    </Text>
                  </View>
                  <View style={styles.rowRightCluster}>
                    <View style={styles.valuePill}>
                      <Text style={styles.valuePillText}>Day {billingCycle.startDay}</Text>
                    </View>
                    <Animated.View style={{ transform: [{ rotate: cycleChevronRotate }] }}>
                      <ChevronDown size={16} color={Palette.mutedSoft} />
                    </Animated.View>
                  </View>
                </ScalePressable>

                {cycleExpanded ? (
                  <AnimatedDisclosure>
                    <View style={[styles.cycleDrawer, styles.rowBorder]}>
                      {/* Quick Presets */}
                      <View style={styles.presetRow}>
                        {[
                          { day: 1, label: '1st' },
                          { day: 24, label: '24th' },
                          { day: 25, label: '25th' },
                          { day: 28, label: '28th' },
                        ].map((preset) => {
                          const active = billingCycle.startDay === preset.day;
                          return (
                            <ScalePressable
                              key={preset.day}
                              style={styles.presetChipWrap}
                              contentStyle={[
                                styles.presetChip,
                                active && styles.presetChipActive,
                              ]}
                              scaleTo={0.94}
                              onPress={() => {
                                AppHaptics.selection();
                                onChangeBillingCycle({
                                  ...billingCycle,
                                  startDay: preset.day,
                                });
                              }}
                            >
                              <Text
                                style={[
                                  styles.presetChipText,
                                  active && styles.presetChipTextActive,
                                ]}
                              >
                                {preset.label}
                              </Text>
                            </ScalePressable>
                          );
                        })}
                      </View>

                      {/* Day Stepper */}
                      <View style={styles.drawerControlRow}>
                        <Text style={styles.drawerControlLabel}>Cycle Start Day</Text>
                        <View style={styles.stepperCluster}>
                          <ScalePressable
                            contentStyle={[
                              styles.stepperBtn,
                              billingCycle.startDay <= 1 && styles.stepperBtnDisabled,
                            ]}
                            scaleTo={0.9}
                            disabled={billingCycle.startDay <= 1}
                            onPress={() => {
                              AppHaptics.selection();
                              onChangeBillingCycle({
                                ...billingCycle,
                                startDay: Math.max(1, billingCycle.startDay - 1),
                              });
                            }}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityRole="button"
                            accessibilityLabel="Decrease cycle start day"
                          >
                            <Minus size={13} color={Palette.ink} />
                          </ScalePressable>
                          <Text style={styles.stepperValue}>{billingCycle.startDay}</Text>
                          <ScalePressable
                            contentStyle={[
                              styles.stepperBtn,
                              billingCycle.startDay >= 28 && styles.stepperBtnDisabled,
                            ]}
                            scaleTo={0.9}
                            disabled={billingCycle.startDay >= 28}
                            onPress={() => {
                              AppHaptics.selection();
                              onChangeBillingCycle({
                                ...billingCycle,
                                startDay: Math.min(28, billingCycle.startDay + 1),
                              });
                            }}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            accessibilityRole="button"
                            accessibilityLabel="Increase cycle start day"
                          >
                            <Plus size={13} color={Palette.ink} />
                          </ScalePressable>
                        </View>
                      </View>

                      {/* Weekend Shift */}
                      {billingCycle.startDay > 1 ? (
                        <ScalePressable
                          contentStyle={[styles.drawerControlRow, { marginTop: 10 }]}
                          scaleTo={0.985}
                          onPress={() => {
                            AppHaptics.selection();
                            onChangeBillingCycle({
                              ...billingCycle,
                              adjustWeekendToFriday: !billingCycle.adjustWeekendToFriday,
                            });
                          }}
                          accessibilityRole="switch"
                          accessibilityState={{ checked: billingCycle.adjustWeekendToFriday }}
                        >
                          <View style={{ flex: 1, marginRight: 10 }}>
                            <Text style={styles.drawerControlLabel}>Shift Weekend to Friday</Text>
                            <Text style={styles.drawerControlHint}>
                              Start Friday if day {billingCycle.startDay} is Sat/Sun
                            </Text>
                          </View>
                          <ToggleSwitch value={billingCycle.adjustWeekendToFriday} />
                        </ScalePressable>
                      ) : null}
                    </View>
                  </AnimatedDisclosure>
                ) : null}
              </>
            ) : null}

            {/* USD / IDR Exchange Rate Row */}
            <View style={styles.rowItem}>
              <View style={[styles.iconTile, { backgroundColor: Palette.tintIncome }]}>
                <DollarSign size={16} color={Palette.accentTeal} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>USD / IDR Rate</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  $1 = Rp {exchangeRate.toLocaleString('id-ID')} ·{' '}
                  {exchangeRateInfo?.isLive ? 'Live' : 'Estimated'}
                </Text>
              </View>
              {onRefreshExchangeRate ? (
                <ScalePressable
                  contentStyle={styles.iconActionBtn}
                  scaleTo={0.9}
                  onPress={handleRefreshLiveRate}
                  disabled={refreshingRate}
                  accessibilityRole="button"
                  accessibilityLabel="Refresh live exchange rate"
                >
                  <Animated.View
                    style={{
                      transform: [
                        {
                          rotate: spinAnim.interpolate({
                            inputRange: [0, 1],
                            outputRange: ['0deg', '360deg'],
                          }),
                        },
                      ],
                    }}
                  >
                    <RefreshCw size={15} color={Palette.primary} />
                  </Animated.View>
                </ScalePressable>
              ) : null}
            </View>
          </View>
        </StaggeredReveal>

        {/* 2. SECURITY */}
        <StaggeredReveal visible={visible} index={1}>
          <Text style={styles.groupLabel}>Security</Text>
          <View style={styles.groupCard}>
            <ScalePressable
              contentStyle={[styles.rowItem, (hasChangePinRow || hasBiometricsRow) && styles.rowBorder]}
              scaleTo={0.985}
              onPress={onToggleLock}
              disabled={!onToggleLock}
              accessibilityRole="switch"
              accessibilityState={{ checked: isLockEnabled }}
            >
              <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                <Lock size={16} color={Palette.ink} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>App Lock</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>
                  {lockStatusSubtitle}
                </Text>
              </View>
              <ToggleSwitch value={isLockEnabled} />
            </ScalePressable>

            {hasChangePinRow ? (
              <AnimatedDisclosure>
                <ScalePressable
                  contentStyle={[styles.rowItem, hasBiometricsRow && styles.rowBorder]}
                  scaleTo={0.985}
                  onPress={onChangePin}
                  accessibilityRole="button"
                >
                  <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                    <KeyRound size={16} color={Palette.ink} />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Change PIN</Text>
                    <Text style={styles.rowSubtitle}>Update your 4-digit passcode</Text>
                  </View>
                  <ChevronRight size={16} color={Palette.mutedSoft} />
                </ScalePressable>
              </AnimatedDisclosure>
            ) : null}

            {hasBiometricsRow ? (
              <AnimatedDisclosure>
                <ScalePressable
                  contentStyle={styles.rowItem}
                  scaleTo={0.985}
                  onPress={onToggleBiometrics}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: isBiometricsEnabled }}
                >
                  <View style={[styles.iconTile, { backgroundColor: Palette.tintIncome }]}>
                    <Fingerprint size={16} color={Palette.accentTeal} />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Unlock with {biometricType}</Text>
                    <Text style={styles.rowSubtitle}>
                      {isBiometricsEnabled ? 'Enabled on app launch' : 'PIN only'}
                    </Text>
                  </View>
                  <ToggleSwitch value={isBiometricsEnabled} />
                </ScalePressable>
              </AnimatedDisclosure>
            ) : null}
          </View>
        </StaggeredReveal>

        {/* 3. DATA & EXPORTS */}
        <StaggeredReveal visible={visible} index={2}>
          <Text style={styles.groupLabel}>Data & Exports</Text>
          <View style={styles.groupCard}>
            {autoBackupStatus.supported ? (
              <>
                <ScalePressable
                  contentStyle={[
                    styles.rowItem,
                    !autoBackupStatus.directoryUri && styles.rowBorder,
                  ]}
                  scaleTo={0.985}
                  onPress={handleToggleAutoBackup}
                  disabled={isDbBusy}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: autoBackupStatus.enabled }}
                >
                  <View style={[styles.iconTile, { backgroundColor: Palette.tintIncome }]}>
                    <HardDrive size={16} color={Palette.accentTeal} />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Daily Auto-Backup</Text>
                    <Text style={styles.rowSubtitle} numberOfLines={1}>
                      {autoBackupStatus.enabled
                        ? `${autoBackupStatus.directoryLabel || 'Local folder'} · Rolling 2 files`
                        : autoBackupStatus.directoryUri
                          ? `Paused · ${autoBackupStatus.directoryLabel || 'Local folder'}`
                          : 'Save 2 rolling files daily to a folder'}
                    </Text>
                  </View>
                  {autoBackupBusy ? (
                    <ActivityIndicator size="small" color={Palette.primary} />
                  ) : (
                    <ToggleSwitch value={autoBackupStatus.enabled} />
                  )}
                </ScalePressable>

                {autoBackupStatus.directoryUri ? (
                  <View style={[styles.autoBackupDrawer, styles.rowBorder]}>
                    <Text
                      style={[
                        styles.autoBackupMeta,
                        (autoBackupStatus.lastStatus === 'error' ||
                          autoBackupStatus.lastStatus === 'skipped_wipe_guard') &&
                          styles.autoBackupMetaWarn,
                      ]}
                    >
                      {autoBackupStatus.lastError
                        ? autoBackupStatus.lastError
                        : autoBackupStatus.lastBackupAt
                          ? `Last saved ${formatAutoBackupTime(autoBackupStatus.lastBackupAt)} · latest & previous`
                          : 'Ready — saves automatically every 24 hours'}
                    </Text>
                    <View style={styles.autoBackupActions}>
                      <ScalePressable
                        style={styles.autoBackupBtnWrap}
                        contentStyle={styles.autoBackupBtn}
                        scaleTo={0.97}
                        onPress={handlePickAutoBackupFolder}
                        disabled={isDbBusy}
                      >
                        <Text style={styles.autoBackupBtnText}>Change Folder</Text>
                      </ScalePressable>
                      <ScalePressable
                        style={styles.autoBackupBtnWrap}
                        contentStyle={[styles.autoBackupBtn, styles.autoBackupBtnPrimary]}
                        scaleTo={0.97}
                        onPress={handleRunAutoBackupNow}
                        disabled={isDbBusy}
                      >
                        <Text style={[styles.autoBackupBtnText, styles.autoBackupBtnTextPrimary]}>
                          Back Up Now
                        </Text>
                      </ScalePressable>
                    </View>
                  </View>
                ) : null}
              </>
            ) : null}

            <ScalePressable
              contentStyle={[styles.rowItem, styles.rowBorder]}
              scaleTo={0.985}
              onPress={handleExport}
              disabled={exporting || isDbBusy}
            >
              <View style={[styles.iconTile, { backgroundColor: Palette.tintExpense }]}>
                <Download size={16} color={Palette.primary} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>Export Backup</Text>
                <Text style={styles.rowSubtitle}>Full JSON snapshot</Text>
              </View>
              {exporting ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : (
                <ChevronRight size={16} color={Palette.mutedSoft} />
              )}
            </ScalePressable>

            <ScalePressable
              contentStyle={[styles.rowItem, (hasUndoRow || hasCsvRow || hasPdfRow) && styles.rowBorder]}
              scaleTo={0.985}
              onPress={handlePickAndRestore}
              disabled={isDbBusy}
            >
              <View style={[styles.iconTile, { backgroundColor: Palette.tintInfo }]}>
                <FolderOpen size={16} color="#2563EB" />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>Restore Data</Text>
                <Text style={styles.rowSubtitle}>Import from JSON backup</Text>
              </View>
              {importing || pickingFile ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : (
                <ChevronRight size={16} color={Palette.mutedSoft} />
              )}
            </ScalePressable>

            {hasUndoRow ? (
              <ScalePressable
                contentStyle={[styles.rowItem, (hasCsvRow || hasPdfRow) && styles.rowBorder]}
                scaleTo={0.985}
                onPress={handleUndoRestore}
                disabled={isDbBusy}
              >
                <View style={[styles.iconTile, { backgroundColor: Palette.tintWarning }]}>
                  <Undo2 size={16} color={Palette.accentAmber} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle}>
                    {isUndoWipe ? 'Undo Last Wipe' : 'Undo Last Restore'}
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    {isUndoWipe ? 'Recover data cleared before wipe' : 'Revert previous import'}
                  </Text>
                </View>
                {undoing ? (
                  <ActivityIndicator size="small" color={Palette.primary} />
                ) : (
                  <ChevronRight size={16} color={Palette.mutedSoft} />
                )}
              </ScalePressable>
            ) : null}

            {hasCsvRow ? (
              <ScalePressable
                contentStyle={[styles.rowItem, hasPdfRow && styles.rowBorder]}
                scaleTo={0.985}
                onPress={handleExportCSV}
                disabled={exportingCSV || isDbBusy}
              >
                <View style={[styles.iconTile, { backgroundColor: Palette.tintIncome }]}>
                  <FileSpreadsheet size={16} color={Palette.accentTeal} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle}>Export Ledger</Text>
                  <Text style={styles.rowSubtitle}>CSV for Excel & Sheets</Text>
                </View>
                {exportingCSV ? (
                  <ActivityIndicator size="small" color={Palette.primary} />
                ) : (
                  <ChevronRight size={16} color={Palette.mutedSoft} />
                )}
              </ScalePressable>
            ) : null}

            {hasPdfRow ? (
              <ScalePressable
                contentStyle={styles.rowItem}
                scaleTo={0.985}
                onPress={handleExportPDF}
                disabled={exportingPDF || isDbBusy}
              >
                <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                  <FileText size={16} color={Palette.ink} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle}>Monthly Statement</Text>
                  <Text style={styles.rowSubtitle}>Formatted PDF report</Text>
                </View>
                {exportingPDF ? (
                  <ActivityIndicator size="small" color={Palette.primary} />
                ) : (
                  <ChevronRight size={16} color={Palette.mutedSoft} />
                )}
              </ScalePressable>
            ) : null}
          </View>
          <Text style={styles.groupFootnote}>
            Exported files are unencrypted — store them securely.
          </Text>
        </StaggeredReveal>

        {/* 4. PRIVACY & ABOUT */}
        <StaggeredReveal visible={visible} index={3}>
          <Text style={styles.groupLabel}>Privacy & About</Text>
          <View style={styles.groupCard}>
            <ScalePressable
              contentStyle={[styles.rowItem, HAS_VALID_PRIVACY_URL && styles.rowBorder]}
              scaleTo={0.985}
              onPress={handleShowPrivacySummary}
            >
              <View style={[styles.iconTile, { backgroundColor: Palette.tintIncome }]}>
                <ShieldCheck size={16} color={Palette.accentTeal} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>Privacy & Data</Text>
                <Text style={styles.rowSubtitle}>How your data is stored & handled</Text>
              </View>
              <ChevronRight size={16} color={Palette.mutedSoft} />
            </ScalePressable>

            {HAS_VALID_PRIVACY_URL ? (
              <ScalePressable
                contentStyle={styles.rowItem}
                scaleTo={0.985}
                onPress={handleOpenPrivacyPolicy}
              >
                <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                  <ExternalLink size={16} color={Palette.ink} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle}>Online Privacy Policy</Text>
                  <Text style={styles.rowSubtitle}>Open in browser</Text>
                </View>
                <ChevronRight size={16} color={Palette.mutedSoft} />
              </ScalePressable>
            ) : null}
          </View>
        </StaggeredReveal>

        {/* 5. DEVELOPER TOOLS (__DEV__ only) & 6. DANGER ZONE */}
        <StaggeredReveal visible={visible} index={4}>
          {__DEV__ ? (
            <>
              <Text style={styles.groupLabel}>Developer (Dev Only)</Text>
              <View style={styles.groupCard}>
                <ScalePressable
                  contentStyle={styles.rowItem}
                  scaleTo={0.985}
                  onPress={handleLoadDummyData}
                  disabled={isDbBusy}
                >
                  <View style={[styles.iconTile, { backgroundColor: Palette.tintWarning }]}>
                    <FlaskConical size={16} color={Palette.accentAmber} />
                  </View>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>Load Dummy Test Data</Text>
                    <Text style={styles.rowSubtitle}>6-month sample set across accounts</Text>
                  </View>
                  {seedingDummy ? (
                    <ActivityIndicator size="small" color={Palette.primary} />
                  ) : (
                    <ChevronRight size={16} color={Palette.mutedSoft} />
                  )}
                </ScalePressable>
              </View>
            </>
          ) : null}

          <Text style={[styles.groupLabel, { color: Palette.error }]}>Danger Zone</Text>
          <View style={[styles.groupCard, styles.dangerGroupCard]}>
            <ScalePressable
              contentStyle={styles.rowItem}
              scaleTo={0.985}
              onPress={handleWipeData}
              disabled={isDbBusy}
            >
              <View style={[styles.iconTile, { backgroundColor: '#FDF2F2' }]}>
                <Trash2 size={16} color={Palette.error} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={[styles.rowTitle, { color: Palette.error }]}>Wipe All Data</Text>
                <Text style={styles.rowSubtitle}>Erase all accounts, pockets & history</Text>
              </View>
              {wiping ? (
                <ActivityIndicator size="small" color={Palette.error} />
              ) : (
                <ChevronRight size={16} color={Palette.error} />
              )}
            </ScalePressable>
          </View>

          <Text style={styles.appVersionFooter}>REKA · Version {appVersion}</Text>
        </StaggeredReveal>
      </KeyboardSafeContainer>

      {/* Dedicated Full-Page Privacy & Data Notice Sub-Screen */}
      <BottomSheetModal
        visible={privacySheetVisible}
        onClose={() => setPrivacySheetVisible(false)}
        fullPage={true}
        presentation="push"
      >
        <ModalHeader
          title="Privacy & Data"
          onClose={() => setPrivacySheetVisible(false)}
          leadingIcon="back"
        />

        <ScrollView
          style={styles.privacyScroll}
          contentContainerStyle={[
            styles.privacyScrollContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 28 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Editorial Lead */}
          <StaggeredReveal visible={privacySheetVisible} index={0}>
            <View style={styles.privacyLeadBlock}>
              <Text style={styles.privacyLeadTitle}>
                Your financial data stays on your device.
              </Text>
              <Text style={styles.privacyLeadBody}>
                REKA works offline without an account. We do not collect, track, sell, or store your personal financial records on external servers.
              </Text>
            </View>
          </StaggeredReveal>

          {/* Grouped Plain-Language Sections */}
          {PRIVACY_SECTIONS.map((section, sectionIdx) => (
            <StaggeredReveal
              key={section.id}
              visible={privacySheetVisible}
              index={sectionIdx + 1}
            >
              <Text style={styles.privacySectionLabel}>{section.heading}</Text>
              <View style={styles.groupCard}>
                {section.items.map((item, idx) => {
                  const isLast = idx === section.items.length - 1;
                  return (
                    <View
                      key={item.key}
                      style={[styles.privacyDocRow, !isLast && styles.rowBorder]}
                    >
                      <Text style={styles.privacyDocTitle}>{item.title}</Text>
                      <Text style={styles.privacyDocBody}>{item.body}</Text>
                    </View>
                  );
                })}
              </View>
            </StaggeredReveal>
          ))}

          {/* Optional Support & Online Policy Links */}
          {(SUPPORT_EMAIL || HAS_VALID_PRIVACY_URL) ? (
            <StaggeredReveal
              visible={privacySheetVisible}
              index={PRIVACY_SECTIONS.length + 1}
            >
              <Text style={styles.privacySectionLabel}>More Information</Text>
              <View style={styles.groupCard}>
                {HAS_VALID_PRIVACY_URL ? (
                  <ScalePressable
                    contentStyle={[styles.rowItem, Boolean(SUPPORT_EMAIL) && styles.rowBorder]}
                    scaleTo={0.985}
                    onPress={handleOpenPrivacyPolicy}
                  >
                    <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                      <ExternalLink size={16} color={Palette.ink} />
                    </View>
                    <View style={styles.rowTextCol}>
                      <Text style={styles.rowTitle}>Full Privacy Policy</Text>
                      <Text style={styles.rowSubtitle}>Read online in browser</Text>
                    </View>
                    <ChevronRight size={16} color={Palette.mutedSoft} />
                  </ScalePressable>
                ) : null}

                {SUPPORT_EMAIL ? (
                  <ScalePressable
                    contentStyle={styles.rowItem}
                    scaleTo={0.985}
                    onPress={handleOpenSupportEmail}
                    accessibilityRole="button"
                    accessibilityLabel={`Contact support at ${SUPPORT_EMAIL}`}
                  >
                    <View style={[styles.iconTile, { backgroundColor: Palette.surfaceSoft }]}>
                      <Mail size={16} color={Palette.ink} />
                    </View>
                    <View style={styles.rowTextCol}>
                      <Text style={styles.rowTitle}>Contact Support</Text>
                      <Text style={styles.rowSubtitle}>{SUPPORT_EMAIL}</Text>
                    </View>
                    <ChevronRight size={16} color={Palette.mutedSoft} />
                  </ScalePressable>
                ) : null}
              </View>
            </StaggeredReveal>
          ) : null}

          <Text style={styles.privacyFooterNote}>
            You can export or permanently erase all local records anytime from Settings · REKA v{appVersion}
          </Text>
        </ScrollView>
      </BottomSheetModal>
    </BottomSheetModal>

      <CustomAlertModal
        visible={alertConfig.visible}
        alertId={alertConfig.id}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        type={alertConfig.type}
        onClose={hideAlert}
      />
    </>
  );
};

const styles = StyleSheet.create({
  groupLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 14,
    marginBottom: 7,
    marginLeft: 4,
  },
  groupCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  dangerGroupCard: {
    borderColor: '#FADBD8',
  },
  groupFootnote: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.mutedSoft,
    marginTop: 6,
    marginLeft: 4,
    marginBottom: 2,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairlineSoft,
  },
  iconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTextCol: {
    flex: 1,
  },
  rowTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  rowSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 1,
  },
  rowRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  valuePill: {
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  valuePillText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  iconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Smooth Spring Toggle Switch
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Palette.white,
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.14,
    shadowRadius: 2,
    elevation: 2,
  },

  // Collapsible Payday Cycle Drawer
  cycleDrawer: {
    backgroundColor: Palette.canvas,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  autoBackupDrawer: {
    backgroundColor: Palette.canvas,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 12,
  },
  autoBackupMeta: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16.5,
    color: Palette.muted,
    marginBottom: 10,
  },
  autoBackupMetaWarn: {
    color: Palette.accentAmber,
  },
  autoBackupActions: {
    flexDirection: 'row',
    gap: 8,
  },
  autoBackupBtnWrap: {
    flex: 1,
  },
  autoBackupBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  autoBackupBtnPrimary: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  autoBackupBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  autoBackupBtnTextPrimary: {
    color: Palette.white,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  presetChipWrap: {
    flex: 1,
  },
  presetChip: {
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  presetChipActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  presetChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  presetChipTextActive: {
    color: Palette.white,
  },
  drawerControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drawerControlLabel: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  drawerControlHint: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 1,
  },
  stepperCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.38,
  },
  stepperValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
    minWidth: 24,
    textAlign: 'center',
  },
  appVersionFooter: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.mutedSoft,
    textAlign: 'center',
    marginTop: 22,
    marginBottom: 6,
  },

  // Dedicated Privacy & Data Sub-Screen (Editorial Layout)
  privacyScroll: {
    flex: 1,
  },
  privacyScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  privacyLeadBlock: {
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  privacyLeadTitle: {
    ...Typography.editorialTitle,
    fontSize: 23,
    lineHeight: 30,
    color: Palette.ink,
  },
  privacyLeadBody: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 21,
    color: Palette.muted,
    marginTop: 8,
  },
  privacySectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    marginTop: 18,
    marginBottom: 8,
    marginLeft: 4,
  },
  privacyDocRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  privacyDocTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 4,
  },
  privacyDocBody: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19.5,
    color: Palette.muted,
  },
  privacyFooterNote: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 17,
    color: Palette.mutedSoft,
    textAlign: 'center',
    marginTop: 22,
    paddingHorizontal: 12,
  },
});
