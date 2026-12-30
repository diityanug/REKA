import { Platform } from 'react-native';
import { Directory, File } from 'expo-file-system';
import {
  exportAllData,
  getSetting,
  setSetting,
} from './database';
import { withExternalSystemFlow } from '../utils/fileStorage';

type BackgroundTaskModule = typeof import('expo-background-task');
type TaskManagerModule = typeof import('expo-task-manager');

function loadBackgroundModules(): {
  BackgroundTask: BackgroundTaskModule;
  TaskManager: TaskManagerModule;
} | null {
  if (Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require('expo') as {
      requireOptionalNativeModule?: (name: string) => unknown;
    };
    if (
      typeof requireOptionalNativeModule === 'function' &&
      (!requireOptionalNativeModule('ExpoTaskManager') ||
        !requireOptionalNativeModule('ExpoBackgroundTask'))
    ) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const TaskManager = require('expo-task-manager') as TaskManagerModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const BackgroundTask = require('expo-background-task') as BackgroundTaskModule;
    if (!TaskManager || !BackgroundTask) return null;
    return { BackgroundTask, TaskManager };
  } catch {
    return null;
  }
}

export const AUTO_BACKUP_TASK_NAME = 'REKA_DAILY_AUTO_BACKUP_V1';
export const AUTO_BACKUP_LATEST_BASENAME = 'reka-auto-latest';
export const AUTO_BACKUP_PREV_BASENAME = 'reka-auto-previous';
export const AUTO_BACKUP_LATEST_FILENAME = `${AUTO_BACKUP_LATEST_BASENAME}.json`;
export const AUTO_BACKUP_PREV_FILENAME = `${AUTO_BACKUP_PREV_BASENAME}.json`;
export const AUTO_BACKUP_INTERVAL_MINUTES = 24 * 60;
export const AUTO_BACKUP_INTERVAL_MS = AUTO_BACKUP_INTERVAL_MINUTES * 60 * 1000;

const KEY_ENABLED = 'auto_backup_enabled';
const KEY_DIR_URI = 'auto_backup_dir_uri';
const KEY_DIR_LABEL = 'auto_backup_dir_label';
const KEY_LAST_AT = 'auto_backup_last_at';
const KEY_LAST_CHECKED_AT = 'auto_backup_last_checked_at';
const KEY_LAST_HASH = 'auto_backup_last_hash';
const KEY_LAST_TX_COUNT = 'auto_backup_last_tx_count';
const KEY_LAST_STATUS = 'auto_backup_last_status';
const KEY_LAST_ERROR = 'auto_backup_last_error';

export type AutoBackupLastStatus =
  | ''
  | 'ok'
  | 'skipped_unchanged'
  | 'skipped_empty'
  | 'skipped_wipe_guard'
  | 'error';

export interface AutoBackupStatus {
  supported: boolean;
  enabled: boolean;
  directoryUri: string;
  directoryLabel: string;
  lastBackupAt: string;
  lastCheckedAt: string;
  lastStatus: AutoBackupLastStatus;
  lastError: string;
}

export interface AutoBackupGuardInput {
  currentTxCount: number;
  currentAssetCount: number;
  currentWalletCount: number;
  currentTotalBalance: number;
  lastBackedUpTxCount: number;
  lastHash: string;
  currentHash: string;
  force?: boolean;
}

export interface AutoBackupGuardDecision {
  allowed: boolean;
  reason?: 'empty_database' | 'wipe_guard' | 'unchanged';
}

export interface RunAutoBackupResult {
  outcome: 'written' | 'skipped_unchanged' | 'skipped_empty' | 'skipped_wipe_guard' | 'not_configured' | 'error';
  rotatedPrevious?: boolean;
  error?: string;
  status: AutoBackupStatus;
}

/**
 * Extracts a clean human-readable folder path (e.g. "Documents/REKA Backups")
 * from an Android SAF tree URI or local file URI.
 */
export function formatBackupDirectoryLabel(uri: string): string {
  const raw = (uri || '').trim();
  if (!raw) return '';
  try {
    const decoded = decodeURIComponent(raw);
    const treeIdx = decoded.lastIndexOf('/tree/');
    const segment = treeIdx >= 0 ? decoded.slice(treeIdx + 6) : decoded;
    const colonIdx = segment.indexOf(':');
    const clean = (colonIdx >= 0 ? segment.slice(colonIdx + 1) : segment)
      .replace(/^\/+|\/+$/g, '')
      .trim();
    if (clean) return clean;
    if (segment.toLowerCase().includes('primary')) return 'Internal Storage';
    return segment.split('/').filter(Boolean).pop() || 'Selected Folder';
  } catch {
    return 'Selected Folder';
  }
}

/**
 * Deterministic 64-bit FNV-1a fingerprint of a REKA export payload, ignoring volatile `exportedAt`
 * so unchanged days never rotate away a genuinely distinct previous backup.
 */
export function computeBackupContentFingerprint(exportJson: string): string {
  let normalized = exportJson;
  try {
    const parsed = JSON.parse(exportJson);
    if (parsed && typeof parsed === 'object') {
      const { exportedAt: _ignored, ...stablePayload } = parsed;
      normalized = JSON.stringify(stablePayload);
    }
  } catch {
    normalized = exportJson;
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (ch + i) & 0xffff;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}:${normalized.length}`;
}

/**
 * Safety guard preventing empty or freshly-wiped databases from overwriting valid backups,
 * and preventing identical snapshots from churning out the previous rolling slot.
 */
export function evaluateAutoBackupGuard(
  input: AutoBackupGuardInput
): AutoBackupGuardDecision {
  if (input.force) {
    return { allowed: true };
  }

  const isEffectivelyEmpty =
    input.currentTxCount === 0 &&
    input.currentAssetCount === 0 &&
    input.currentWalletCount <= 1 &&
    Math.abs(input.currentTotalBalance) < 0.01;

  if (input.lastBackedUpTxCount >= 5 && input.currentTxCount === 0) {
    return { allowed: false, reason: 'wipe_guard' };
  }
  if (isEffectivelyEmpty) {
    return { allowed: false, reason: 'empty_database' };
  }
  if (input.lastHash && input.currentHash && input.lastHash === input.currentHash) {
    return { allowed: false, reason: 'unchanged' };
  }
  return { allowed: true };
}

export function isAutoBackupDue(
  lastRunIso: string,
  nowMs: number = Date.now()
): boolean {
  if (!lastRunIso || !lastRunIso.trim()) return true;
  const parsed = Date.parse(lastRunIso);
  if (!Number.isFinite(parsed)) return true;
  return nowMs - parsed >= AUTO_BACKUP_INTERVAL_MS;
}

export function matchesAutoBackupFile(fileName: string, targetBaseName: string): boolean {
  const clean = (fileName || '').trim().toLowerCase();
  const base = targetBaseName.trim().toLowerCase();
  return clean === `${base}.json` || clean === base;
}

function getEntryName(entry: File | Directory): string {
  try {
    if (entry instanceof File && entry.name) return entry.name;
    const decoded = decodeURIComponent(entry.uri || '');
    const parts = decoded.split(/[/:]/).filter(Boolean);
    return parts[parts.length - 1] || '';
  } catch {
    return '';
  }
}

/**
 * Writes the new latest JSON into the chosen SAF directory while preserving the prior
 * latest snapshot in `reka-auto-previous.json` (rolling 2-file rotation, max 2 files).
 */
async function writeTextSafelyToSlot(
  directory: Directory,
  existingMatches: File[],
  basename: string,
  content: string
): Promise<void> {
  // Prefer overwriting the primary existing file in-place so there is never a window
  // where the backup disappears if storage is full or SAF throws mid-write.
  if (existingMatches.length > 0) {
    try {
      await existingMatches[0].write(content);
      for (const extra of existingMatches.slice(1)) {
        try {
          extra.delete();
        } catch {
          // Best-effort duplicate cleanup
        }
      }
      return;
    } catch {
      // Fall back to create-first then remove old files only after the new write succeeds
    }
  }

  const nextFile = directory.createFile(basename, 'application/json');
  await nextFile.write(content);

  for (const oldFile of existingMatches) {
    if (oldFile.uri === nextFile.uri) continue;
    try {
      oldFile.delete();
    } catch {
      // Best-effort cleanup
    }
  }
}

async function writeRollingBackupFiles(
  directoryUri: string,
  freshJson: string
): Promise<{ rotatedPrevious: boolean }> {
  const directory = new Directory(directoryUri);
  const entries = directory.list();

  const latestMatches: File[] = [];
  const prevMatches: File[] = [];
  for (const entry of entries) {
    if (!(entry instanceof File)) continue;
    const name = getEntryName(entry);
    if (matchesAutoBackupFile(name, AUTO_BACKUP_LATEST_BASENAME)) {
      latestMatches.push(entry);
    } else if (matchesAutoBackupFile(name, AUTO_BACKUP_PREV_BASENAME)) {
      prevMatches.push(entry);
    }
  }

  let rotatedPrevious = false;
  if (latestMatches.length > 0) {
    let existingLatestContent = '';
    try {
      existingLatestContent = await latestMatches[0].text();
    } catch {
      existingLatestContent = '';
    }

    if (existingLatestContent.trim().startsWith('{')) {
      await writeTextSafelyToSlot(
        directory,
        prevMatches,
        AUTO_BACKUP_PREV_BASENAME,
        existingLatestContent
      );
      rotatedPrevious = true;
    }
  }

  await writeTextSafelyToSlot(directory, latestMatches, AUTO_BACKUP_LATEST_BASENAME, freshJson);
  return { rotatedPrevious };
}

export async function getAutoBackupStatus(): Promise<AutoBackupStatus> {
  const [
    enabledRaw,
    directoryUri,
    directoryLabel,
    lastBackupAt,
    lastCheckedAt,
    lastStatusRaw,
    lastError,
  ] = await Promise.all([
    getSetting(KEY_ENABLED, '0'),
    getSetting(KEY_DIR_URI, ''),
    getSetting(KEY_DIR_LABEL, ''),
    getSetting(KEY_LAST_AT, ''),
    getSetting(KEY_LAST_CHECKED_AT, ''),
    getSetting(KEY_LAST_STATUS, ''),
    getSetting(KEY_LAST_ERROR, ''),
  ]);

  const validStatus: AutoBackupLastStatus =
    lastStatusRaw === 'ok' ||
    lastStatusRaw === 'skipped_unchanged' ||
    lastStatusRaw === 'skipped_empty' ||
    lastStatusRaw === 'skipped_wipe_guard' ||
    lastStatusRaw === 'error'
      ? lastStatusRaw
      : '';

  return {
    supported: Platform.OS === 'android',
    enabled: enabledRaw === '1' && Boolean(directoryUri.trim()),
    directoryUri: directoryUri.trim(),
    directoryLabel: directoryLabel.trim() || formatBackupDirectoryLabel(directoryUri),
    lastBackupAt: lastBackupAt.trim(),
    lastCheckedAt: lastCheckedAt.trim(),
    lastStatus: validStatus,
    lastError: lastError.trim(),
  };
}

async function syncAutoBackupTaskRegistration(enabled: boolean): Promise<void> {
  if (Platform.OS !== 'android') return;
  const mods = loadBackgroundModules();
  if (!mods) return;
  const { BackgroundTask, TaskManager } = mods;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(AUTO_BACKUP_TASK_NAME);
    if (enabled) {
      const status = await BackgroundTask.getStatusAsync();
      if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
      if (!isRegistered) {
        await BackgroundTask.registerTaskAsync(AUTO_BACKUP_TASK_NAME, {
          minimumInterval: AUTO_BACKUP_INTERVAL_MINUTES,
        });
      }
    } else if (isRegistered) {
      await BackgroundTask.unregisterTaskAsync(AUTO_BACKUP_TASK_NAME);
    }
  } catch {
    // Non-fatal in Expo Go or older native builds where background worker isn't linked yet
  }
}

let activeBackupPromise: Promise<RunAutoBackupResult> | null = null;

export async function runAutoBackupNow(options: {
  force?: boolean;
  trigger?: 'manual' | 'foreground' | 'background';
} = {}): Promise<RunAutoBackupResult> {
  if (activeBackupPromise) {
    return activeBackupPromise;
  }

  const run = async (): Promise<RunAutoBackupResult> => {
    const currentStatus = await getAutoBackupStatus();
    if (!currentStatus.supported || !currentStatus.directoryUri) {
      return { outcome: 'not_configured', status: currentStatus };
    }
    if (!options.force && !currentStatus.enabled) {
      return { outcome: 'not_configured', status: currentStatus };
    }

    const nowIso = new Date().toISOString();
    try {
      const [exportJson, lastHash, lastTxCountRaw] = await Promise.all([
        exportAllData(),
        getSetting(KEY_LAST_HASH, ''),
        getSetting(KEY_LAST_TX_COUNT, '0'),
      ]);

      const parsed = JSON.parse(exportJson);
      const currentTxCount = Array.isArray(parsed.transactions) ? parsed.transactions.length : 0;
      const currentAssetCount = Array.isArray(parsed.investmentAssets)
        ? parsed.investmentAssets.length
        : 0;
      const currentWallets: { balance?: number }[] = Array.isArray(parsed.wallets)
        ? parsed.wallets
        : [];
      const currentTotalBalance = currentWallets.reduce(
        (sum, w) => sum + (Number(w.balance) || 0),
        0
      );
      const currentHash = computeBackupContentFingerprint(exportJson);
      const lastBackedUpTxCount = Math.max(0, Math.round(Number(lastTxCountRaw) || 0));

      const decision = evaluateAutoBackupGuard({
        currentTxCount,
        currentAssetCount,
        currentWalletCount: currentWallets.length,
        currentTotalBalance,
        lastBackedUpTxCount,
        lastHash,
        currentHash,
        force: options.force,
      });

      if (!decision.allowed) {
        if (decision.reason === 'unchanged') {
          await Promise.all([
            setSetting(KEY_LAST_CHECKED_AT, nowIso),
            setSetting(KEY_LAST_STATUS, 'skipped_unchanged'),
            setSetting(KEY_LAST_ERROR, ''),
          ]);
          return {
            outcome: 'skipped_unchanged',
            status: await getAutoBackupStatus(),
          };
        }
        const statusKey: AutoBackupLastStatus =
          decision.reason === 'wipe_guard' ? 'skipped_wipe_guard' : 'skipped_empty';
        const reasonMsg =
          decision.reason === 'wipe_guard'
            ? 'Paused after data wipe to protect your previous backup files. Tap "Back Up Now" if you want to overwrite.'
            : 'Skipped because no accounts or transactions exist yet.';
        await Promise.all([
          setSetting(KEY_LAST_CHECKED_AT, nowIso),
          setSetting(KEY_LAST_STATUS, statusKey),
          setSetting(KEY_LAST_ERROR, reasonMsg),
        ]);
        return {
          outcome: statusKey,
          error: reasonMsg,
          status: await getAutoBackupStatus(),
        };
      }

      const { rotatedPrevious } = await writeRollingBackupFiles(
        currentStatus.directoryUri,
        exportJson
      );

      await Promise.all([
        setSetting(KEY_LAST_AT, nowIso),
        setSetting(KEY_LAST_CHECKED_AT, nowIso),
        setSetting(KEY_LAST_HASH, currentHash),
        setSetting(KEY_LAST_TX_COUNT, String(currentTxCount)),
        setSetting(KEY_LAST_STATUS, 'ok'),
        setSetting(KEY_LAST_ERROR, ''),
      ]);

      return {
        outcome: 'written',
        rotatedPrevious,
        status: await getAutoBackupStatus(),
      };
    } catch (err: any) {
      const rawMsg = String(err?.message || '');
      const isPermIssue = /permission|denied|not exist|not readable|not writable|security|revoked/i.test(
        rawMsg
      );
      const friendlyError = isPermIssue
        ? 'Folder access expired or folder was removed. Pick your backup folder again.'
        : 'Could not write auto-backup file. Check available storage and folder access.';

      await Promise.all([
        setSetting(KEY_LAST_STATUS, 'error'),
        setSetting(KEY_LAST_ERROR, friendlyError),
      ]).catch(() => {});

      return {
        outcome: 'error',
        error: friendlyError,
        status: await getAutoBackupStatus(),
      };
    }
  };

  activeBackupPromise = run().finally(() => {
    activeBackupPromise = null;
  });
  return activeBackupPromise;
}

export async function pickAndConfigureAutoBackupFolder(): Promise<{
  configured: boolean;
  cancelled?: boolean;
  preservedExistingBackup?: boolean;
  status?: AutoBackupStatus;
  error?: string;
}> {
  if (Platform.OS !== 'android') {
    return {
      configured: false,
      error: 'Automatic folder backup is currently supported on Android devices.',
    };
  }

  try {
    const picked = await withExternalSystemFlow(() => Directory.pickDirectoryAsync());
    if (!picked || !picked.uri) {
      return { configured: false, cancelled: true };
    }

    const label = formatBackupDirectoryLabel(picked.uri);
    const nowIso = new Date().toISOString();

    // Verify we can actually write to the selected folder BEFORE persisting config/enabling it,
    // so a failed or read-only folder never leaves Settings stuck in an enabled error state.
    try {
      const exportJson = await exportAllData();
      const parsed = JSON.parse(exportJson);
      const currentTxCount = Array.isArray(parsed.transactions) ? parsed.transactions.length : 0;
      const currentAssetCount = Array.isArray(parsed.investmentAssets)
        ? parsed.investmentAssets.length
        : 0;
      const currentWallets: { balance?: number }[] = Array.isArray(parsed.wallets)
        ? parsed.wallets
        : [];
      const currentTotalBalance = currentWallets.reduce(
        (sum, w) => sum + (Number(w.balance) || 0),
        0
      );
      const currentHash = computeBackupContentFingerprint(exportJson);

      const isEffectivelyEmpty =
        currentTxCount === 0 &&
        currentAssetCount === 0 &&
        currentWallets.length <= 1 &&
        Math.abs(currentTotalBalance) < 0.01;

      const directory = new Directory(picked.uri);
      const existingEntries = directory.list();
      const hasExistingBackup = existingEntries.some(
        (entry) =>
          entry instanceof File &&
          matchesAutoBackupFile(getEntryName(entry), AUTO_BACKUP_LATEST_BASENAME)
      );

      // Protect existing backup files if user connects a previous backup folder from a fresh/empty install
      if (isEffectivelyEmpty && hasExistingBackup) {
        const probeName = `reka-write-probe-${Date.now()}`;
        const probeFile = directory.createFile(probeName, 'application/json');
        try {
          await probeFile.write('{}');
        } finally {
          try {
            probeFile.delete();
          } catch {
            // Best-effort probe cleanup
          }
        }

        const safeMsg =
          'Folder connected. Existing backup files were preserved because your current data is empty.';
        await Promise.all([
          setSetting(KEY_DIR_URI, picked.uri),
          setSetting(KEY_DIR_LABEL, label),
          setSetting(KEY_ENABLED, '1'),
          setSetting(KEY_LAST_CHECKED_AT, nowIso),
          setSetting(KEY_LAST_STATUS, 'skipped_empty'),
          setSetting(KEY_LAST_ERROR, safeMsg),
        ]);

        await syncAutoBackupTaskRegistration(true);
        return {
          configured: true,
          preservedExistingBackup: true,
          status: await getAutoBackupStatus(),
        };
      }

      await writeRollingBackupFiles(picked.uri, exportJson);

      await Promise.all([
        setSetting(KEY_DIR_URI, picked.uri),
        setSetting(KEY_DIR_LABEL, label),
        setSetting(KEY_ENABLED, '1'),
        setSetting(KEY_LAST_AT, nowIso),
        setSetting(KEY_LAST_CHECKED_AT, nowIso),
        setSetting(KEY_LAST_HASH, currentHash),
        setSetting(KEY_LAST_TX_COUNT, String(currentTxCount)),
        setSetting(KEY_LAST_STATUS, 'ok'),
        setSetting(KEY_LAST_ERROR, ''),
      ]);

      await syncAutoBackupTaskRegistration(true);
      return {
        configured: true,
        status: await getAutoBackupStatus(),
      };
    } catch (writeErr: any) {
      const writeMsg = String(writeErr?.message || '');
      const friendly = /permission|denied|security|eacces/i.test(writeMsg)
        ? 'Could not write to the selected folder. Please pick a writable folder in Documents or Downloads.'
        : 'Could not write the initial backup to the selected folder. Please try another folder.';
      return {
        configured: false,
        error: friendly,
        status: await getAutoBackupStatus(),
      };
    }
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (/cancel|dismiss/i.test(msg)) {
      return { configured: false, cancelled: true };
    }
    return {
      configured: false,
      error: 'Could not select backup folder. Please try choosing another folder in Documents or Downloads.',
    };
  }
}

export async function setAutoBackupEnabled(enabled: boolean): Promise<AutoBackupStatus> {
  await setSetting(KEY_ENABLED, enabled ? '1' : '0');
  if (!enabled) {
    await setSetting(KEY_LAST_ERROR, '');
  }
  await syncAutoBackupTaskRegistration(enabled);
  return getAutoBackupStatus();
}

/**
 * Clears a stale `skipped_wipe_guard` pause banner once the user recovers data
 * (e.g. via Undo Last Wipe), so Settings immediately reflects a healthy state.
 */
export async function clearAutoBackupWipeGuardNotice(): Promise<void> {
  try {
    const status = await getSetting(KEY_LAST_STATUS, '');
    if (status === 'skipped_wipe_guard') {
      await Promise.all([setSetting(KEY_LAST_STATUS, ''), setSetting(KEY_LAST_ERROR, '')]);
    }
  } catch {
    // Best-effort cleanup
  }
}

/**
 * Smart foreground daily check: if Auto-Backup is enabled and >= 24h have elapsed since
 * the last backup or check, runs silently in the background without interrupting UI.
 */
export async function maybeRunScheduledForegroundAutoBackup(): Promise<RunAutoBackupResult | null> {
  if (Platform.OS !== 'android') return null;
  try {
    const status = await getAutoBackupStatus();
    if (!status.enabled || !status.directoryUri) return null;
    // Keep WorkManager task registered in case OS cleared it after update
    void syncAutoBackupTaskRegistration(true);

    const lastTimestamp = status.lastCheckedAt || status.lastBackupAt;
    if (!isAutoBackupDue(lastTimestamp)) return null;

    return await runAutoBackupNow({ force: false, trigger: 'foreground' });
  } catch {
    return null;
  }
}

// Register top-level background task for headless Android WorkManager wakeups.
// Guarded so Expo Go, older Dev Builds, or Node tests never crash if native modules aren't linked.
try {
  const mods = loadBackgroundModules();
  if (
    mods &&
    typeof mods.TaskManager.defineTask === 'function' &&
    typeof mods.TaskManager.isTaskDefined === 'function' &&
    !mods.TaskManager.isTaskDefined(AUTO_BACKUP_TASK_NAME)
  ) {
    const { BackgroundTask, TaskManager } = mods;
    TaskManager.defineTask(AUTO_BACKUP_TASK_NAME, async () => {
      try {
        const status = await getAutoBackupStatus();
        if (!status.enabled || !status.directoryUri) {
          return BackgroundTask.BackgroundTaskResult.Success;
        }
        const lastTimestamp = status.lastCheckedAt || status.lastBackupAt;
        if (!isAutoBackupDue(lastTimestamp)) {
          return BackgroundTask.BackgroundTaskResult.Success;
        }
        const res = await runAutoBackupNow({ force: false, trigger: 'background' });
        return res.outcome === 'error'
          ? BackgroundTask.BackgroundTaskResult.Failed
          : BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
  }
} catch {
  // Ignore when executed outside native Expo runtime
}
