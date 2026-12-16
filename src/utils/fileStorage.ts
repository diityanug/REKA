import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

const MAX_BACKUP_FILE_BYTES = 15 * 1024 * 1024; // 15 MB safety cap before loading into memory
const MAX_EXTERNAL_FLOW_GRACE_MS = 3 * 60 * 1000;

let externalSystemFlowCount = 0;
let externalSystemFlowStartedAt = 0;

/**
 * Tracks active intentional OS picker/share flows (Camera, Gallery, DocumentPicker, SAF, Share sheet)
 * so AppState 'background' transitions caused by system sheets do not unexpectedly trigger App Lock.
 */
export async function withExternalSystemFlow<T>(fn: () => Promise<T>): Promise<T> {
  externalSystemFlowCount += 1;
  externalSystemFlowStartedAt = Date.now();
  try {
    return await fn();
  } finally {
    externalSystemFlowCount = Math.max(0, externalSystemFlowCount - 1);
    if (externalSystemFlowCount === 0) {
      externalSystemFlowStartedAt = 0;
    }
  }
}

export function isExternalSystemFlowActive(): boolean {
  if (externalSystemFlowCount <= 0) return false;
  return Date.now() - externalSystemFlowStartedAt < MAX_EXTERNAL_FLOW_GRACE_MS;
}

/**
 * Safely deletes a single temporary file URI only if it resides inside `FileSystem.cacheDirectory`.
 */
export async function deleteTempCacheUri(uri?: string | null): Promise<void> {
  try {
    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir || typeof uri !== 'string' || !uri.startsWith(cacheDir)) return;
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // Non-critical cache cleanup
  }
}

/**
 * Removes leftover temporary REKA export / scanner / DocumentPicker / ImagePicker / Print cache files.
 */
export async function clearSensitiveTempFiles(): Promise<void> {
  try {
    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) return;
    const entries = await FileSystem.readDirectoryAsync(cacheDir);
    await Promise.all(
      entries
        .filter((name) => /^(REKA_|bk_\d+_|st_\d+_|Print)/i.test(name))
        .map((name) =>
          FileSystem.deleteAsync(`${cacheDir}${name}`, { idempotent: true }).catch(() => {})
        )
    );
    for (const subDir of ['Print', 'DocumentPicker', 'ImagePicker']) {
      const targetDir = `${cacheDir}${subDir}`;
      const dirInfo = await FileSystem.getInfoAsync(targetDir);
      if (dirInfo.exists) {
        await FileSystem.deleteAsync(targetDir, { idempotent: true }).catch(() => {});
      }
    }
  } catch {
    // Non-critical cache cleanup
  }
}

function sanitizeExportFilename(filename: string): string {
  const cleaned = String(filename || 'REKA_export.txt')
    .replace(/[/\\]/g, '_')
    .replace(/\.\./g, '_')
    .replace(/[\x00-\x1f<>:"|?*]/g, '_')
    .trim();
  return cleaned || 'REKA_export.txt';
}

/**
 * Saves a file by letting the user choose a target folder directly via StorageAccessFramework (Android)
 * or via system file sharing / save to files (iOS / Fallback).
 */
export async function saveTextFileDirectly(
  filename: string,
  content: string,
  mimeType: string = 'application/json'
): Promise<{ success: boolean; uri?: string; cancelled?: boolean }> {
  const safeFilename = sanitizeExportFilename(filename);

  if (Platform.OS === 'android') {
    try {
      // 1. Request user to pick a folder in My Files / File Manager
      const permissions = await withExternalSystemFlow(() =>
        FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync()
      );
      if (!permissions.granted) {
        return { success: false, cancelled: true };
      }

      // 2. Per expo-file-system SAF docs, pass filename WITHOUT extension because Android
      // appends the extension automatically from mimeType (prevents `.json.json` / `.csv.csv`).
      const safBaseName = safeFilename.replace(/\.[^.]+$/, '') || safeFilename;
      const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        safBaseName,
        mimeType
      );

      // 3. Write content into the file
      await FileSystem.writeAsStringAsync(fileUri, content, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      return { success: true, uri: fileUri };
    } catch (err: any) {
      // If user dismisses or SAF fails, fallback to temporary file with Sharing dialog
      if (__DEV__) {
        console.warn('StorageAccessFramework save error, falling back to Sharing:', err);
      }
    }
  }

  // iOS or Android Fallback: Clear stale export artifacts first, write to cacheDirectory, then open Share sheet
  if (!FileSystem.cacheDirectory) {
    throw new Error('Temporary cache directory is unavailable.');
  }
  const tempUri = `${FileSystem.cacheDirectory}${safeFilename}`;
  try {
    await clearSensitiveTempFiles();
    await FileSystem.writeAsStringAsync(tempUri, content, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await withExternalSystemFlow(() =>
        Sharing.shareAsync(tempUri, {
          mimeType,
          dialogTitle: `Save ${safeFilename}`,
          UTI: mimeType === 'application/json' ? 'public.json' : 'public.comma-separated-values-text',
        })
      );
      return { success: true };
    }

    return { success: false };
  } catch (err: any) {
    throw new Error(err.message || 'Failed to save file');
  } finally {
    FileSystem.deleteAsync(tempUri, { idempotent: true }).catch(() => {});
  }
}

/**
 * Opens "My Files" / system document picker so the user can select their JSON backup file directly.
 */
export async function pickBackupFile(): Promise<{
  success: boolean;
  content?: string;
  filename?: string;
  cancelled?: boolean;
}> {
  try {
    const result = await withExternalSystemFlow(() =>
      DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/*', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      })
    );

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { success: false, cancelled: true };
    }

    const asset = result.assets[0];
    let fileContent = '';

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
      if (typeof fileSize === 'number' && fileSize > MAX_BACKUP_FILE_BYTES) {
        throw new Error(
          'The selected backup file is too large (max 15 MB). Please select a valid REKA backup file.'
        );
      }

      try {
        fileContent = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      } catch {
        // Fallback 1: StorageAccessFramework on Android
        if (Platform.OS === 'android' && asset.uri.startsWith('content://')) {
          try {
            fileContent = await FileSystem.StorageAccessFramework.readAsStringAsync(asset.uri, {
              encoding: FileSystem.EncodingType.UTF8,
            });
          } catch {}
        }
        // Fallback 2: copy to cache directory then read
        if (!fileContent) {
          const cachePath = `${FileSystem.cacheDirectory}bk_${Date.now()}_backup.json`;
          try {
            await FileSystem.copyAsync({ from: asset.uri, to: cachePath });
            fileContent = await FileSystem.readAsStringAsync(cachePath, {
              encoding: FileSystem.EncodingType.UTF8,
            });
          } catch {} finally {
            FileSystem.deleteAsync(cachePath, { idempotent: true }).catch(() => {});
          }
        }
        // Fallback 3: native fetch
        if (!fileContent) {
          try {
            const res = await fetch(asset.uri);
            fileContent = await res.text();
          } catch {}
        }
      }
    } finally {
      if (
        FileSystem.cacheDirectory &&
        typeof asset.uri === 'string' &&
        asset.uri.startsWith(FileSystem.cacheDirectory)
      ) {
        FileSystem.deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
      }
    }

    if (!fileContent) {
      throw new Error('Could not read the selected backup file content.');
    }

    const byteLength =
      typeof TextEncoder !== 'undefined'
        ? new TextEncoder().encode(fileContent).byteLength
        : fileContent.length * 2;
    if (byteLength > MAX_BACKUP_FILE_BYTES) {
      throw new Error(
        'The selected backup file is too large (max 15 MB). Please select a valid REKA backup file.'
      );
    }

    return {
      success: true,
      content: fileContent,
      filename: asset.name,
    };
  } catch (err: any) {
    throw new Error(err.message || 'Failed to read selected file');
  }
}
