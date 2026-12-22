export type StorageScopeTransition = 'claim-unowned' | 'same-user' | 'switch-user';

export function getStorageScopeTransition(
  ownerUid: string | null | undefined,
  nextUid: string,
): StorageScopeTransition {
  if (!ownerUid) return 'claim-unowned';
  return ownerUid === nextUid ? 'same-user' : 'switch-user';
}

export function getUserScopedStorageKey(storageKey: string, uid: string): string {
  return `${storageKey}::user:${uid}`;
}
