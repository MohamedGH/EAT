export interface DemoDataRemovalResult<T> {
  remaining: T[];
  removedCount: number;
}

/**
 * Remove only deterministic demo rows. Personal records and other collections
 * (meals, custom foods, routines, settings and feedback) are left untouched.
 */
export function removeDemoEntries<T extends { id?: string }>(
  entries: readonly T[],
): DemoDataRemovalResult<T> {
  let removedCount = 0;
  const remaining = entries.filter((entry) => {
    if (typeof entry?.id === 'string' && entry.id.startsWith('seed_')) {
      removedCount += 1;
      return false;
    }
    return true;
  });

  return { remaining, removedCount };
}
