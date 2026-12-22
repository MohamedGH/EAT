const SAFE_DOCUMENT_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export interface MissingCloudRecord<T> {
  id: string;
  record: T;
}

/**
 * Keep already-valid document IDs stable across devices. This makes local
 * imports idempotent and allows a later sign-in to recognize cloud mirrors.
 */
export function toCloudDocumentId(sourceId: string): string {
  const value = String(sourceId || '').trim();
  if (SAFE_DOCUMENT_ID.test(value)) return value;

  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72) || 'record';
  return `local_${(hash >>> 0).toString(36)}_${suffix}`.slice(0, 128);
}

/**
 * Select personal local records which do not exist in Firestore yet.
 * Demo seed records are never migrated and duplicate local IDs are collapsed.
 */
export function getMissingCloudRecords<T extends { id?: unknown }>(
  records: readonly T[],
  existingCloudIds: ReadonlySet<string>,
): MissingCloudRecord<T>[] {
  const seen = new Set<string>();
  const missing: MissingCloudRecord<T>[] = [];

  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id.trim()) continue;
    if (record.id.startsWith('seed_')) continue;

    const id = toCloudDocumentId(record.id);
    if (existingCloudIds.has(id) || seen.has(id)) continue;

    seen.add(id);
    missing.push({ id, record });
  }

  return missing;
}
