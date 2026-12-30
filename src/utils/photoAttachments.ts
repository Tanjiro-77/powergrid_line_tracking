import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';

import { addTowerPhoto, deleteTowerPhoto } from '@/src/db/database';
import { Tower, TowerPhoto } from '@/src/types/grid';

function getPhotosDir(): Directory {
  const dir = new Directory(Paths.document, 'gridtrace_photos');
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

/**
 * Attach an offline photo to a tower (and optional patrol log).
 * Uses `expo-document-picker` with `image/*` so it works identically in Expo Go
 * and standalone APK builds with zero extra native camera dependencies.
 * Copies the image bytes into private device storage (`Paths.document/gridtrace_photos`).
 */
export async function pickAndAttachTowerPhoto(
  tower: Tower,
  options?: { patrolLogId?: string | null; caption?: string }
): Promise<TowerPhoto | null> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: false,
    type: 'image/*',
  });

  if (result.canceled || !result.assets?.length) {
    return null;
  }

  const asset = result.assets[0];
  const extMatch = (asset.name || '').match(/\.(jpe?g|png|webp|heic)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const safeLoc = (tower.locNo || 'tower').replace(/[^a-zA-Z0-9_-]/g, '_');
  const destName = `${safeLoc}_${Date.now()}.${ext}`;
  const dir = getPhotosDir();
  const destFile = new File(dir, destName);

  // Copy bytes reliably from Android SAF URI into app-private storage
  let copied = false;
  try {
    const src = new File(asset.uri);
    const bytes = await src.bytes();
    if (bytes && bytes.length > 0) {
      destFile.write(bytes);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    const res = await fetch(asset.uri);
    const buf = await res.arrayBuffer();
    destFile.write(new Uint8Array(buf));
  }

  return addTowerPhoto({
    towerId: tower.id,
    patrolLogId: options?.patrolLogId ?? null,
    lineId: tower.lineId,
    locNo: tower.locNo || tower.name,
    voltageLabel: tower.voltageLabel || '',
    fileUri: destFile.uri,
    latitude: tower.latitude,
    longitude: tower.longitude,
    caption: options?.caption || asset.name || '',
  });
}

/**
 * Remove both the SQLite reference and the private local photo file (best-effort).
 */
export async function removeTowerPhoto(photo: TowerPhoto): Promise<void> {
  await deleteTowerPhoto(photo.id);
  try {
    if (photo.fileUri.includes('gridtrace_photos')) {
      const f = new File(photo.fileUri);
      if (f.exists) f.delete();
    }
  } catch {
    // Ignore missing file on disk
  }
}
