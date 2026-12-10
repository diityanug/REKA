import * as FileSystem from 'expo-file-system/legacy';

const RECEIPTS_DIR_NAME = 'receipts';

function getReceiptsDir(): string | null {
  if (!FileSystem.documentDirectory) return null;
  const base = FileSystem.documentDirectory.endsWith('/')
    ? FileSystem.documentDirectory
    : `${FileSystem.documentDirectory}/`;
  return `${base}${RECEIPTS_DIR_NAME}/`;
}

async function ensureReceiptsDir(): Promise<string | null> {
  const dir = getReceiptsDir();
  if (!dir) return null;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
    return dir;
  } catch {
    return null;
  }
}

function resolveReceiptExtension(sourceUri?: string | null, mimeType?: string | null): string {
  const mime = (mimeType || '').trim().toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/heic') return 'heic';
  if (mime === 'image/heif') return 'heif';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';

  if (sourceUri) {
    const cleanPath = sourceUri.split(/[?#]/)[0].toLowerCase();
    const match = cleanPath.match(/\.(jpg|jpeg|png|webp|heic|heif)$/);
    if (match) {
      return match[1] === 'jpeg' ? 'jpg' : match[1];
    }
  }
  return 'jpg';
}

/**
 * Persists a captured receipt image into the app's private document storage
 * so it remains viewable in Transaction Details after the temp cache is cleared.
 */
export async function saveReceiptImage(
  sourceUri?: string | null,
  base64?: string | null,
  mimeType?: string | null
): Promise<string> {
  const dir = await ensureReceiptsDir();
  if (!dir) return '';

  const ext = resolveReceiptExtension(sourceUri, mimeType);
  const filename = `receipt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const targetUri = `${dir}${filename}`;

  try {
    if (sourceUri) {
      // If it is already saved safely in our receipts dir, reuse it directly
      const safeExisting = sanitizeLocalReceiptUri(sourceUri);
      if (safeExisting) {
        const existing = await FileSystem.getInfoAsync(safeExisting);
        if (existing.exists) return safeExisting;
      }
      const srcInfo = await FileSystem.getInfoAsync(sourceUri);
      if (srcInfo.exists) {
        await FileSystem.copyAsync({ from: sourceUri, to: targetUri });
        return targetUri;
      }
    }

    if (base64) {
      await FileSystem.writeAsStringAsync(targetUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return targetUri;
    }
  } catch {
    return '';
  }

  return '';
}

/**
 * Validates that a URI points strictly to a single file directly inside REKA's
 * private `receipts/` directory (blocks `..` path traversal, subdirectories,
 * query/fragment strings, and remote `http(s)://` URLs).
 */
export function sanitizeLocalReceiptUri(rawUri?: unknown): string {
  if (typeof rawUri !== 'string') return '';
  const trimmed = rawUri.trim();
  if (!trimmed) return '';
  const dir = getReceiptsDir();
  if (!dir || !trimmed.startsWith(dir)) return '';
  const remainder = trimmed.slice(dir.length);
  if (!remainder || /[?#\\/\0]/.test(remainder)) return '';
  let decoded = remainder;
  try {
    decoded = decodeURIComponent(remainder);
  } catch {
    return '';
  }
  if (
    !decoded ||
    decoded === '.' ||
    decoded === '..' ||
    decoded.includes('..') ||
    /[?#\\/\0]/.test(decoded)
  ) {
    return '';
  }
  return trimmed;
}

/**
 * Deletes a receipt image only when it resides safely inside REKA's private receipts directory.
 */
export async function deleteReceiptImageIfLocal(uri?: string | null): Promise<void> {
  const safeUri = sanitizeLocalReceiptUri(uri);
  if (!safeUri) return;
  try {
    await FileSystem.deleteAsync(safeUri, { idempotent: true });
  } catch {
    // Best-effort cleanup; never block transaction deletion
  }
}

/**
 * Removes all saved receipt images (called when wiping all data).
 */
export async function clearAllReceiptImages(): Promise<void> {
  const dir = getReceiptsDir();
  if (!dir) return;
  try {
    await FileSystem.deleteAsync(dir, { idempotent: true });
  } catch {
    // Ignore cleanup errors
  }
}
