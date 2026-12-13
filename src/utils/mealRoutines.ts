import type { IntakeEntry, MealMoment } from '../types/nutrition';
import { shiftDateKey } from './nutrition';

export interface MealRoutine {
  id: string;
  mealMoment: MealMoment;
  sourceDateKey: string;
  entries: IntakeEntry[];
  totalCalories: number;
  occurrenceCount: number;
}

interface MealGroup {
  dateKey: string;
  mealMoment: MealMoment;
  entries: IntakeEntry[];
  signature: string;
}

const ROUTINE_LOOKBACK_DAYS = 89;

function getMealSignature(entries: IntakeEntry[]): string {
  const moment = entries[0]?.mealMoment ?? 'lunch';
  const items = entries
    .map((entry) => `${entry.category}:${entry.name.trim().toLocaleLowerCase('fr-FR')}`)
    .sort()
    .join('|');
  return `${moment}|${items}`;
}

function hashSignature(signature: string): string {
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index += 1) {
    hash ^= signature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Builds reusable multi-item meals from the user's own history.
 * Demo rows, future rows, the currently selected day and stale history are
 * excluded so a routine can only be replayed from an earlier real meal.
 */
export function buildMealRoutines(
  entries: IntakeEntry[],
  referenceDateKey: string,
  limit = 3
): MealRoutine[] {
  const cutoffDateKey = shiftDateKey(referenceDateKey, -ROUTINE_LOOKBACK_DAYS);
  const groups = new Map<string, MealGroup>();

  for (const entry of entries) {
    if (
      !entry ||
      entry.id.startsWith('seed_') ||
      !entry.name.trim() ||
      entry.dateKey < cutoffDateKey ||
      entry.dateKey >= referenceDateKey
    ) {
      continue;
    }

    const groupKey = `${entry.dateKey}:${entry.mealMoment}`;
    const group = groups.get(groupKey) ?? {
      dateKey: entry.dateKey,
      mealMoment: entry.mealMoment,
      entries: [],
      signature: '',
    };
    group.entries.push(entry);
    groups.set(groupKey, group);
  }

  const candidates = [...groups.values()]
    .filter((group) => group.entries.length >= 2)
    .map((group) => {
      group.entries.sort((a, b) => a.timeStr.localeCompare(b.timeStr));
      group.signature = getMealSignature(group.entries);
      return group;
    });

  const datesBySignature = new Map<string, Set<string>>();
  const latestBySignature = new Map<string, MealGroup>();

  for (const group of candidates) {
    const dates = datesBySignature.get(group.signature) ?? new Set<string>();
    dates.add(group.dateKey);
    datesBySignature.set(group.signature, dates);

    const latest = latestBySignature.get(group.signature);
    if (!latest || group.dateKey > latest.dateKey) {
      latestBySignature.set(group.signature, group);
    }
  }

  return [...latestBySignature.values()]
    .map((group) => ({
      id: `meal-${hashSignature(group.signature)}`,
      mealMoment: group.mealMoment,
      sourceDateKey: group.dateKey,
      entries: group.entries,
      totalCalories: group.entries.reduce((total, entry) => total + entry.totalCalories, 0),
      occurrenceCount: datesBySignature.get(group.signature)?.size ?? 1,
    }))
    .sort((a, b) =>
      b.sourceDateKey.localeCompare(a.sourceDateKey) ||
      b.occurrenceCount - a.occurrenceCount ||
      b.entries.length - a.entries.length
    )
    .slice(0, Math.max(0, limit));
}
