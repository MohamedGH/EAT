import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from '../lib/firebase';
import type { CatalogItem, IntakeEntry, MealRecord, MacronutrientsPer100, MicronutrientsPer100, PersonalMealRoutine, UserSettings } from '../types/nutrition';
import type { SuggestionFeedback } from '../utils/nutrition';
import { validatePersonalMealRoutine } from '../utils/personalMealRoutines';
import { getMissingCloudRecords, toCloudDocumentId } from '../utils/cloudSyncMigration';
import { getStorageScopeTransition, getUserScopedStorageKey } from '../utils/accountStorageScope';
import { removeDemoEntries } from '../utils/demoData';
import {
  createDeterministicSeedEntries,
  DEFAULT_SETTINGS,
  formatLocalDateKey,
  generateSafeId,
  validateCustomItemInput,
  validateEntryInput,
} from '../utils/nutrition';

const STORAGE_ENTRIES_KEY = 'carnetcal_entries_v1';
const STORAGE_CUSTOM_ITEMS_KEY = 'carnetcal_custom_items_v1';
const STORAGE_SETTINGS_KEY = 'carnetcal_settings_v1';
const STORAGE_SUGGESTION_FEEDBACK_KEY = 'carnetcal_suggestion_feedback_v1';
const STORAGE_MEAL_ROUTINES_KEY = 'carnetcal_personal_meal_routines_v1';
const STORAGE_MEALS_KEY = 'carnetcal_meals_v1';
const STORAGE_SEEDED_KEY = 'carnetcal_seeded_v1';
const STORAGE_OWNER_KEY = 'carnetcal_storage_owner_uid_v1';
const ACCOUNT_SCOPED_STORAGE_KEYS = [
  STORAGE_ENTRIES_KEY,
  STORAGE_CUSTOM_ITEMS_KEY,
  STORAGE_SETTINGS_KEY,
  STORAGE_SUGGESTION_FEEDBACK_KEY,
  STORAGE_MEAL_ROUTINES_KEY,
  STORAGE_MEALS_KEY,
  STORAGE_SEEDED_KEY,
] as const;
const PAGE_SIZE = 300;
const IMPORT_BATCH_SIZE = 100;

function readLocalString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    const serialized = JSON.stringify(value);
    localStorage.setItem(key, serialized);
    const ownerUid = localStorage.getItem(STORAGE_OWNER_KEY);
    if (ownerUid) localStorage.setItem(getUserScopedStorageKey(key, ownerUid), serialized);
  } catch {
    // Storage can be unavailable or full in private browsing contexts.
  }
}

function activateLocalStorageScope(nextUid: string): boolean {
  const ownerUid = readLocalString(STORAGE_OWNER_KEY);
  const transition = getStorageScopeTransition(ownerUid, nextUid);
  if (transition === 'same-user') return false;

  try {
    if (transition === 'claim-unowned') {
      // The first Google account claims the existing guest journal once.
      for (const key of ACCOUNT_SCOPED_STORAGE_KEYS) {
        const value = localStorage.getItem(key);
        if (value !== null) localStorage.setItem(getUserScopedStorageKey(key, nextUid), value);
      }
    } else {
      // Preserve the previous account's local backup before switching users.
      if (ownerUid) {
        for (const key of ACCOUNT_SCOPED_STORAGE_KEYS) {
          const value = localStorage.getItem(key);
          if (value !== null) localStorage.setItem(getUserScopedStorageKey(key, ownerUid), value);
        }
      }

      // Never expose one Google account's local data to another account.
      for (const key of ACCOUNT_SCOPED_STORAGE_KEYS) {
        const value = localStorage.getItem(getUserScopedStorageKey(key, nextUid));
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      // An account with no local cache starts empty instead of receiving demo seeds.
      if (localStorage.getItem(STORAGE_SEEDED_KEY) === null) {
        localStorage.setItem(STORAGE_SEEDED_KEY, '1');
      }
    }
    localStorage.setItem(STORAGE_OWNER_KEY, nextUid);
  } catch {
    // Fail closed: clear shared data so it cannot be migrated into another account.
    try {
      for (const key of ACCOUNT_SCOPED_STORAGE_KEYS) localStorage.removeItem(key);
      localStorage.setItem(STORAGE_SEEDED_KEY, '1');
      localStorage.setItem(STORAGE_OWNER_KEY, nextUid);
    } catch {
      // If storage is unavailable, state is reset below and cannot be migrated from storage.
    }
  }

  return transition === 'switch-user';
}

function getFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  let detail = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) detail = parsed.error;
  } catch {
    // The Firebase SDK may return a plain-text message.
  }

  if (/auth\/unauthorized-domain/i.test(detail)) {
    return "Ce domaine n’est pas autorisé dans Firebase Authentication. Ajoutez le domaine de l’application aux domaines autorisés du projet.";
  }
  if (/auth\/operation-not-allowed/i.test(detail)) {
    return "La connexion Google n’est pas activée dans Firebase Authentication pour ce projet.";
  }
  if (/auth\/popup-blocked/i.test(detail)) {
    return "La fenêtre de connexion Google a été bloquée. Autorisez les fenêtres pop-up pour ce site puis réessayez.";
  }
  if (/auth\/popup-closed-by-user|auth\/cancelled-popup-request/i.test(detail)) {
    return "La fenêtre de connexion Google a été fermée avant la fin de la connexion.";
  }
  if (/auth\/network-request-failed/i.test(detail)) {
    return "La connexion Google n’a pas abouti à cause du réseau. Vérifiez votre connexion puis réessayez.";
  }
  if (/permission-denied|insufficient permissions/i.test(detail)) {
    return "Accès refusé par Firestore. Vérifiez votre connexion et les règles de sécurité du projet.";
  }
  if (/unauthenticated|user-token-expired/i.test(detail)) {
    return "Votre session a expiré. Reconnectez-vous pour continuer.";
  }
  if (/unavailable|offline|network|timeout/i.test(detail)) {
    return "Le service est momentanément inaccessible. Vérifiez votre connexion puis réessayez.";
  }
  return "L'opération n'a pas pu être terminée. Vos données locales n'ont pas été supprimées.";
}

function toIntakeEntry(snapshot: QueryDocumentSnapshot<DocumentData>): IntakeEntry {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    userId: String(data.userId),
    ...(typeof data.mealId === 'string' ? { mealId: data.mealId } : {}),
    name: String(data.name),
    category: data.category === 'drink' ? 'drink' : 'food',
    mealMoment: data.mealMoment as IntakeEntry['mealMoment'],
    dateKey: String(data.dateKey),
    timeStr: String(data.timeStr),
    quantity: Number(data.quantity),
    unitLabel: String(data.unitLabel),
    unitWeight: Number(data.unitWeight),
    weightMode: data.weightMode === 'manual' ? 'manual' : 'auto',
    totalWeight: Number(data.totalWeight),
    kcalPer100: Number(data.kcalPer100),
    totalCalories: Number(data.totalCalories),
    ...(data.micronutrientsPer100 && typeof data.micronutrientsPer100 === 'object' ? { micronutrientsPer100: data.micronutrientsPer100 as MicronutrientsPer100 } : {}),
    ...(data.macronutrientsPer100 && typeof data.macronutrientsPer100 === 'object' ? { macronutrientsPer100: data.macronutrientsPer100 as MacronutrientsPer100 } : {}),
    ...(data.additionalNutrientsPer100 && typeof data.additionalNutrientsPer100 === 'object' ? { additionalNutrientsPer100: data.additionalNutrientsPer100 as Record<string, number> } : {}),
    ...(typeof data.nutritionSource === 'string' ? { nutritionSource: data.nutritionSource as IntakeEntry['nutritionSource'] } : {}),
    ...(typeof data.nutritionSourceReference === 'string' ? { nutritionSourceReference: data.nutritionSourceReference } : {}),
    ...(typeof data.nutritionRetrievedAt === 'string' ? { nutritionRetrievedAt: data.nutritionRetrievedAt } : {}),
  };
}

export interface NewEntryPayload {
  name: string;
  mealId?: string;
  category: IntakeEntry['category'];
  mealMoment: IntakeEntry['mealMoment'];
  dateKey: string;
  timeStr: string;
  quantity: number;
  unitLabel: string;
  unitWeight: number;
  weightMode: IntakeEntry['weightMode'];
  totalWeight: number;
  kcalPer100: number;
  totalCalories: number;
  micronutrientsPer100?: MicronutrientsPer100;
  macronutrientsPer100?: MacronutrientsPer100;
  additionalNutrientsPer100?: Record<string, number>;
  nutritionSource?: IntakeEntry['nutritionSource'];
  nutritionSourceReference?: string;
  nutritionRetrievedAt?: string;
}

export interface NewCustomItemPayload {
  name: string;
  category: CatalogItem['category'];
  unitLabel: string;
  defaultWeightPerUnit: number;
  kcalPer100: number;
  imageUrl?: string;
  sourceProductCode?: string;
  nutritionSource?: CatalogItem['nutritionSource'];
  nutritionSourceReference?: string;
  nutritionRetrievedAt?: string;
  micronutrientsPer100?: CatalogItem['micronutrientsPer100'];
  macronutrientsPer100?: CatalogItem['macronutrientsPer100'];
  additionalNutrientsPer100?: Record<string, number>;
}

export function useNutritionStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncingData, setSyncingData] = useState(false);
  const [loadingMoreEntries, setLoadingMoreEntries] = useState(false);
  const [hasMoreEntries, setHasMoreEntries] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [entries, setEntries] = useState<IntakeEntry[]>(() => {
    const seeded = readLocalString(STORAGE_SEEDED_KEY);
    if (!seeded) {
      const initial = createDeterministicSeedEntries(formatLocalDateKey(new Date()));
      writeLocalJson(STORAGE_ENTRIES_KEY, initial);
      try {
        localStorage.setItem(STORAGE_SEEDED_KEY, '1');
      } catch {
        // Ignore storage access failures.
      }
      return initial;
    }
    return readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []);
  });
  const [olderEntries, setOlderEntries] = useState<IntakeEntry[]>([]);
  const [customItems, setCustomItems] = useState<CatalogItem[]>(() =>
    readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, [])
  );
  const [settings, setSettings] = useState<UserSettings>(() =>
    readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS)
  );
  const [suggestionFeedback, setSuggestionFeedbackState] = useState<SuggestionFeedback[]>(() =>
    readLocalJson<SuggestionFeedback[]>(STORAGE_SUGGESTION_FEEDBACK_KEY, [])
  );
  const [personalMealRoutines, setPersonalMealRoutines] = useState<PersonalMealRoutine[]>(() =>
    readLocalJson<PersonalMealRoutine[]>(STORAGE_MEAL_ROUTINES_KEY, [])
  );
  const [meals, setMeals] = useState<MealRecord[]>(() => readLocalJson<MealRecord[]>(STORAGE_MEALS_KEY, []));

  const lastVisibleEntryRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);

  const reportFirestoreError = useCallback(
    (error: unknown, operation: OperationType, path: string): string => {
      try {
        handleFirestoreError(error, operation, path);
      } catch (wrapped) {
        const message = getFriendlyError(wrapped);
        setActionError(message);
        return message;
      }
      const message = getFriendlyError(error);
      setActionError(message);
      return message;
    },
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser && activateLocalStorageScope(nextUser.uid)) {
        setEntries(readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []));
        setOlderEntries([]);
        setCustomItems(readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, []));
        setSettings(readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS));
        setSuggestionFeedbackState(readLocalJson<SuggestionFeedback[]>(STORAGE_SUGGESTION_FEEDBACK_KEY, []));
        setPersonalMealRoutines(readLocalJson<PersonalMealRoutine[]>(STORAGE_MEAL_ROUTINES_KEY, []));
        setMeals(readLocalJson<MealRecord[]>(STORAGE_MEALS_KEY, []));
      } else if (nextUser) {
        // Persist the claimed guest backup under this account before the first merge.
        for (const key of ACCOUNT_SCOPED_STORAGE_KEYS) {
          const value = readLocalString(key);
          if (value !== null) {
            try { localStorage.setItem(getUserScopedStorageKey(key, nextUser.uid), value); } catch { /* best effort */ }
          }
        }
      }
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Keep the independent local journal up to date while signed out.
  useEffect(() => {
    if (!authReady || user) return;
    writeLocalJson(STORAGE_ENTRIES_KEY, entries);
  }, [authReady, user, entries]);

  useEffect(() => {
    if (!authReady || user) return;
    writeLocalJson(STORAGE_CUSTOM_ITEMS_KEY, customItems);
  }, [authReady, user, customItems]);

  useEffect(() => {
    if (!authReady || user) return;
    writeLocalJson(STORAGE_SETTINGS_KEY, settings);
  }, [authReady, user, settings]);

  useEffect(() => {
    if (!authReady || user) return;
    writeLocalJson(STORAGE_MEAL_ROUTINES_KEY, personalMealRoutines);
  }, [authReady, user, personalMealRoutines]);

  useEffect(() => {
    if (!authReady || user) return;
    writeLocalJson(STORAGE_MEALS_KEY, meals);
  }, [authReady, user, meals]);

  // Subscribe to the newest page; older pages are loaded explicitly on demand.
  useEffect(() => {
    if (!authReady || !user) return;

    const uid = user.uid;
    setSuggestionFeedbackState([]);
    const entriesPath = `users/${uid}/entries`;
    setLoadingCloud(true);
    setOlderEntries([]);
    setHasMoreEntries(false);
    setLoadingMoreEntries(false);
    lastVisibleEntryRef.current = null;

    const settingsRef = doc(db, 'users', uid);
    void (async () => {
      try {
        const snap = await getDoc(settingsRef);
        if (snap.exists()) {
          const data = snap.data();
          const restoredSettings = {
            dailyCalorieGoal: Number(data.dailyCalorieGoal) || DEFAULT_SETTINGS.dailyCalorieGoal,
            dailyHydrationGoalMl: Number(data.dailyHydrationGoalMl) || DEFAULT_SETTINGS.dailyHydrationGoalMl,
          };
          setSettings(restoredSettings);
          writeLocalJson(STORAGE_SETTINGS_KEY, restoredSettings);
        } else {
          const localSettings = readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS);
          await setDoc(settingsRef, {
            userId: uid,
            dailyCalorieGoal: Math.min(10000, Math.max(500, localSettings.dailyCalorieGoal)),
            dailyHydrationGoalMl: Math.min(10000, Math.max(250, localSettings.dailyHydrationGoalMl)),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        reportFirestoreError(error, OperationType.GET, `users/${uid}`);
      }
    })();

    const firstPageQuery = query(
      collection(db, entriesPath),
      where('userId', '==', uid),
      orderBy('dateKey', 'desc'),
      orderBy('timeStr', 'desc'),
      limit(PAGE_SIZE)
    );

    const mealsPath = `users/${uid}/meals`;
    const unsubMeals = onSnapshot(
      query(collection(db, mealsPath), where('userId', '==', uid)),
      (snapshot) => {
        const loaded: MealRecord[] = snapshot.docs.map((item) => {
          const data = item.data();
          return {
            id: item.id,
            name: String(data.name ?? ''),
            mealMoment: data.mealMoment as MealRecord['mealMoment'],
            dateKey: String(data.dateKey ?? ''),
            timeStr: String(data.timeStr ?? ''),
          };
        });
        const sortedMeals = loaded.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.timeStr.localeCompare(a.timeStr));
        setMeals(sortedMeals);
        writeLocalJson(STORAGE_MEALS_KEY, sortedMeals);
      },
      (error) => reportFirestoreError(error, OperationType.LIST, mealsPath)
    );

    const unsubEntries = onSnapshot(
      firstPageQuery,
      (snapshot) => {
        const loaded = snapshot.docs.map(toIntakeEntry);
        setEntries(loaded);
        const localBackup = new Map(readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []).map((entry) => [entry.id, entry]));
        for (const entry of loaded) localBackup.set(entry.id, entry);
        writeLocalJson(STORAGE_ENTRIES_KEY, [...localBackup.values()].sort(
          (a, b) => b.dateKey.localeCompare(a.dateKey) || b.timeStr.localeCompare(a.timeStr)
        ));
        // Keep the cursor aligned with the live first page. New and deleted
        // entries can move the page boundary while the listener is active.
        lastVisibleEntryRef.current = snapshot.docs.at(-1) ?? null;
        setHasMoreEntries(snapshot.docs.length === PAGE_SIZE);
        setLoadingCloud(false);
      },
      (error) => {
        setLoadingCloud(false);
        reportFirestoreError(error, OperationType.LIST, entriesPath);
      }
    );

    const feedbackPath = `users/${uid}/suggestionFeedback`;
    const unsubFeedback = onSnapshot(
      query(collection(db, feedbackPath), where('userId', '==', uid)),
      (snapshot) => {
        const loaded: SuggestionFeedback[] = snapshot.docs.map((item) => {
          const data = item.data();
          return {
            id: item.id,
            itemKey: String(data.itemKey),
            itemName: String(data.itemName),
            category: data.category === 'drink' ? 'drink' : 'food',
            mealMoment: data.mealMoment as SuggestionFeedback['mealMoment'],
            referenceDateKey: String(data.referenceDateKey),
            predictionScore: Number(data.predictionScore),
            predictionLevel: data.predictionLevel as SuggestionFeedback['predictionLevel'],
            vote: data.vote as SuggestionFeedback['vote'],
          };
        });
        setSuggestionFeedbackState(loaded);
        writeLocalJson(STORAGE_SUGGESTION_FEEDBACK_KEY, loaded);
      },
      (error) => reportFirestoreError(error, OperationType.LIST, feedbackPath)
    );

    const itemsPath = `users/${uid}/customItems`;
    const itemsQuery = query(
      collection(db, itemsPath),
      where('userId', '==', uid)
    );

    const unsubItems = onSnapshot(
      itemsQuery,
      (snapshot) => {
        const loaded: CatalogItem[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name),
            category: data.category === 'drink' ? 'drink' : 'food',
            unitLabel: String(data.unitLabel),
            defaultWeightPerUnit: Number(data.defaultWeightPerUnit),
            kcalPer100: Number(data.kcalPer100),
            ...(typeof data.imageUrl === 'string' ? { imageUrl: data.imageUrl } : {}),
            ...(typeof data.sourceProductCode === 'string' ? { sourceProductCode: data.sourceProductCode } : {}),
            ...(data.micronutrientsPer100 && typeof data.micronutrientsPer100 === 'object' ? { micronutrientsPer100: data.micronutrientsPer100 as CatalogItem['micronutrientsPer100'] } : {}),
            ...(data.macronutrientsPer100 && typeof data.macronutrientsPer100 === 'object' ? { macronutrientsPer100: data.macronutrientsPer100 as CatalogItem['macronutrientsPer100'] } : {}),
            ...(data.additionalNutrientsPer100 && typeof data.additionalNutrientsPer100 === 'object' ? { additionalNutrientsPer100: data.additionalNutrientsPer100 as Record<string, number> } : {}),
            ...(typeof data.nutritionSource === 'string' ? { nutritionSource: data.nutritionSource as CatalogItem['nutritionSource'] } : {}),
            ...(typeof data.nutritionSourceReference === 'string' ? { nutritionSourceReference: data.nutritionSourceReference } : {}),
            ...(typeof data.nutritionRetrievedAt === 'string' ? { nutritionRetrievedAt: data.nutritionRetrievedAt } : {}),
            isCustom: true,
          };
        });
        setCustomItems(loaded);
        writeLocalJson(STORAGE_CUSTOM_ITEMS_KEY, loaded);
      },
      (error) => reportFirestoreError(error, OperationType.LIST, itemsPath)
    );

    const routinesPath = `users/${uid}/mealRoutines`;
    const unsubMealRoutines = onSnapshot(
      query(collection(db, routinesPath), where('userId', '==', uid)),
      (snapshot) => {
        const loaded: PersonalMealRoutine[] = snapshot.docs.flatMap((item) => {
          const data = item.data();
          const candidate: PersonalMealRoutine = {
            id: item.id,
            name: String(data.name ?? ''),
            mealMoment: data.mealMoment as PersonalMealRoutine['mealMoment'],
            daysOfWeek: Array.isArray(data.daysOfWeek) ? data.daysOfWeek.map(Number) : [],
            timeStr: String(data.timeStr ?? ''),
            enabled: data.enabled === true,
            items: Array.isArray(data.items) ? data.items as PersonalMealRoutine['items'] : [],
          };
          return validatePersonalMealRoutine(candidate) ? [] : [candidate];
        });
        setPersonalMealRoutines(loaded);
        writeLocalJson(STORAGE_MEAL_ROUTINES_KEY, loaded);
      },
      (error) => reportFirestoreError(error, OperationType.LIST, routinesPath)
    );

    return () => {
      unsubEntries();
      unsubMeals();
      unsubItems();
      unsubFeedback();
      unsubMealRoutines();
    };
  }, [authReady, user, reportFirestoreError]);

  const loadMoreEntries = useCallback(async (): Promise<void> => {
    if (!user || !hasMoreEntries || loadingMoreEntries || !lastVisibleEntryRef.current) return;

    setLoadingMoreEntries(true);
    setActionError(null);
    const entriesPath = `users/${user.uid}/entries`;
    try {
      const nextPageQuery = query(
        collection(db, entriesPath),
        where('userId', '==', user.uid),
        orderBy('dateKey', 'desc'),
        orderBy('timeStr', 'desc'),
        startAfter(lastVisibleEntryRef.current),
        limit(PAGE_SIZE)
      );
      const snapshot = await getDocs(nextPageQuery);
      const loaded = snapshot.docs.map(toIntakeEntry);
      if (snapshot.docs.length > 0) {
        lastVisibleEntryRef.current = snapshot.docs.at(-1) ?? lastVisibleEntryRef.current;
        setOlderEntries((previous) => {
          const merged = new Map(previous.map((entry) => [entry.id, entry]));
          for (const entry of loaded) merged.set(entry.id, entry);
          return [...merged.values()];
        });
      }
      setHasMoreEntries(snapshot.docs.length === PAGE_SIZE);
    } catch (error) {
      reportFirestoreError(error, OperationType.LIST, entriesPath);
    } finally {
      setLoadingMoreEntries(false);
    }
  }, [user, hasMoreEntries, loadingMoreEntries, reportFirestoreError]);

  const createMeal = useCallback(
    async (draft: Omit<MealRecord, 'id'>): Promise<string | null> => {
      setActionError(null);
      const name = draft.name.trim().slice(0, 80);
      if (!name) return 'Donnez un nom à ce repas.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.dateKey)) return 'La date du repas est invalide.';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.timeStr)) return 'L’heure du repas est invalide.';
      if (!['breakfast', 'lunch', 'snack', 'dinner'].includes(draft.mealMoment)) return 'Choisissez un moment de repas valide.';
      const id = generateSafeId('meal');
      const meal: MealRecord = { ...draft, id, name };
      if (!user) {
        setMeals((previous) => [meal, ...previous]);
        return null;
      }
      const path = `users/${user.uid}/meals/${id}`;
      try {
        await setDoc(doc(db, path), {
          ...meal,
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const updateMeal = useCallback(
    async (id: string, draft: Omit<MealRecord, 'id'>): Promise<string | null> => {
      setActionError(null);
      const name = draft.name.trim().slice(0, 80);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return 'Identifiant de repas invalide.';
      if (!name) return 'Donnez un nom à ce repas.';
      if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(draft.dateKey)) return 'La date du repas est invalide.';
      if (!/^([01]\\d|2[0-3]):[0-5]\\d$/.test(draft.timeStr)) return 'L’heure du repas est invalide.';
      if (!['breakfast', 'lunch', 'snack', 'dinner'].includes(draft.mealMoment)) return 'Choisissez un moment de repas valide.';
      const normalized = { ...draft, name };

      if (!user) {
        setMeals((previous) => previous.map((meal) => meal.id === id ? { ...meal, ...normalized } : meal));
        setEntries((previous) => {
          const next = previous.map((entry) => entry.mealId === id
            ? { ...entry, dateKey: draft.dateKey, timeStr: draft.timeStr, mealMoment: draft.mealMoment }
            : entry);
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        setOlderEntries((previous) => previous.map((entry) => entry.mealId === id
          ? { ...entry, dateKey: draft.dateKey, timeStr: draft.timeStr, mealMoment: draft.mealMoment }
          : entry));
        return null;
      }

      const mealPath = `users/${user.uid}/meals/${id}`;
      const entriesPath = `users/${user.uid}/entries`;
      try {
        const mealSnapshot = await getDoc(doc(db, mealPath));
        if (!mealSnapshot.exists()) return 'Ce repas n’existe plus.';
        const userEntries = await getDocs(query(collection(db, entriesPath), where('userId', '==', user.uid)));
        const linkedDocs = userEntries.docs.filter((entryDoc) => entryDoc.data().mealId === id);
        if (linkedDocs.length <= 499) {
          const batch = writeBatch(db);
          batch.update(doc(db, mealPath), { ...normalized, updatedAt: serverTimestamp() });
          for (const entryDoc of linkedDocs) {
            batch.update(entryDoc.ref, {
              dateKey: draft.dateKey,
              timeStr: draft.timeStr,
              mealMoment: draft.mealMoment,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } else {
          for (let offset = 0; offset < linkedDocs.length; offset += 450) {
            const batch = writeBatch(db);
            if (offset === 0) batch.update(doc(db, mealPath), { ...normalized, updatedAt: serverTimestamp() });
            for (const entryDoc of linkedDocs.slice(offset, offset + 450)) {
              batch.update(entryDoc.ref, {
                dateKey: draft.dateKey,
                timeStr: draft.timeStr,
                mealMoment: draft.mealMoment,
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
        }
        const linkedIds = new Set(linkedDocs.map((item) => item.id));
        const syncEntries = (items: IntakeEntry[]) => items.map((entry) => linkedIds.has(entry.id)
          ? { ...entry, dateKey: draft.dateKey, timeStr: draft.timeStr, mealMoment: draft.mealMoment }
          : entry);
        setEntries(syncEntries);
        setOlderEntries(syncEntries);
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.UPDATE, mealPath);
      }
    },
    [user, reportFirestoreError]
  );

  const deleteMeal = useCallback(
    async (id: string): Promise<string | null> => {
      setActionError(null);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return 'Identifiant de repas invalide.';
      if (!user) {
        setMeals((previous) => previous.filter((meal) => meal.id !== id));
        setEntries((previous) => {
          const next = previous.filter((entry) => entry.mealId !== id);
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        setOlderEntries((previous) => previous.filter((entry) => entry.mealId !== id));
        return null;
      }

      const mealPath = `users/${user.uid}/meals/${id}`;
      const entriesPath = `users/${user.uid}/entries`;
      try {
        const userEntries = await getDocs(query(collection(db, entriesPath), where('userId', '==', user.uid)));
        const linkedDocs = userEntries.docs.filter((entryDoc) => entryDoc.data().mealId === id);
        if (linkedDocs.length <= 499) {
          const batch = writeBatch(db);
          for (const entryDoc of linkedDocs) batch.delete(entryDoc.ref);
          batch.delete(doc(db, mealPath));
          await batch.commit();
        } else {
          for (let offset = 0; offset < linkedDocs.length; offset += 450) {
            const batch = writeBatch(db);
            for (const entryDoc of linkedDocs.slice(offset, offset + 450)) batch.delete(entryDoc.ref);
            await batch.commit();
          }
          await deleteDoc(doc(db, mealPath));
        }
        const linkedIds = new Set(linkedDocs.map((item) => item.id));
        setEntries((previous) => previous.filter((entry) => !linkedIds.has(entry.id)));
        setOlderEntries((previous) => previous.filter((entry) => !linkedIds.has(entry.id)));
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.DELETE, mealPath);
      }
    },
    [user, reportFirestoreError]
  );

  const addEntry = useCallback(
    async (payload: NewEntryPayload): Promise<string | null> => {
      setActionError(null);
      const id = generateSafeId('entry');
      const normalized: NewEntryPayload = {
        ...payload,
        name: payload.name.trim().slice(0, 120),
        unitLabel: payload.unitLabel.trim().slice(0, 32),
      };
      const err = validateEntryInput({ id, ...normalized });
      if (err) {
        setActionError(err);
        return err;
      }

      if (!user) {
        setEntries((previous) => {
          const next = [{ id, ...normalized }, ...previous];
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/entries/${id}`;
      try {
        await setDoc(doc(db, path), {
          id,
          userId: user.uid,
          ...normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const addEntries = useCallback(
    async (payloads: NewEntryPayload[]): Promise<string | null> => {
      setActionError(null);
      if (!Array.isArray(payloads) || payloads.length === 0 || payloads.length > 50) {
        const message = 'Sélectionnez entre 1 et 50 éléments pour un ajout groupé.';
        setActionError(message);
        return message;
      }

      const prepared = payloads.map((payload) => {
        const id = generateSafeId('entry');
        const normalized: NewEntryPayload = {
          ...payload,
          name: payload.name.trim().slice(0, 120),
          unitLabel: payload.unitLabel.trim().slice(0, 32),
        };
        return { id, payload: normalized, error: validateEntryInput({ id, ...normalized }) };
      });
      const invalid = prepared.find((item) => item.error);
      if (invalid?.error) {
        setActionError(invalid.error);
        return invalid.error;
      }

      if (!user) {
        setEntries((previous) => {
          const next = [...prepared.map(({ id, payload }) => ({ id, ...payload })), ...previous];
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/entries`;
      try {
        const batch = writeBatch(db);
        for (const item of prepared) {
          batch.set(doc(db, path, item.id), {
            id: item.id,
            userId: user.uid,
            ...item.payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const updateEntry = useCallback(
    async (id: string, payload: NewEntryPayload): Promise<string | null> => {
      setActionError(null);
      const normalized: NewEntryPayload = {
        ...payload,
        name: payload.name.trim().slice(0, 120),
        unitLabel: payload.unitLabel.trim().slice(0, 32),
      };
      const err = validateEntryInput({ id, ...normalized });
      if (err) {
        setActionError(err);
        return err;
      }

      if (!user) {
        setEntries((previous) => {
          const next = previous.map((item) => (item.id === id ? { ...item, ...normalized } : item));
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/entries/${id}`;
      try {
        await updateDoc(doc(db, path), {
          ...normalized,
          updatedAt: serverTimestamp(),
        });
        setOlderEntries((previous) =>
          previous.map((item) => (item.id === id ? { ...item, ...normalized } : item))
        );
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<void> => {
      setActionError(null);
      if (!user) {
        setEntries((previous) => {
          const next = previous.filter((item) => item.id !== id);
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        return;
      }

      const path = `users/${user.uid}/entries/${id}`;
      try {
        await deleteDoc(doc(db, path));
        setOlderEntries((previous) => previous.filter((item) => item.id !== id));
      } catch (error) {
        reportFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const addCustomItem = useCallback(
    async (payload: NewCustomItemPayload): Promise<{ error: string | null; item?: CatalogItem }> => {
      setActionError(null);
      const normalized: NewCustomItemPayload = {
        ...payload,
        name: payload.name.trim().slice(0, 120),
        unitLabel: payload.unitLabel.trim().slice(0, 32),
      };
      const err = validateCustomItemInput(normalized);
      if (err) {
        setActionError(err);
        return { error: err };
      }

      const stableSourceId = normalized.sourceProductCode
        ? `scan_${(normalized.nutritionSource || 'product').replace(/[^a-zA-Z0-9_-]/g, '_')}_${normalized.sourceProductCode.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)}`
        : null;
      const id = stableSourceId || generateSafeId('item');
      const created: CatalogItem = { id, ...normalized, isCustom: true };
      if (!user) {
        setCustomItems((previous) => [created, ...previous.filter((item) => item.id !== id)]);
        return { error: null, item: created };
      }

      const path = `users/${user.uid}/customItems/${id}`;
      try {
        await setDoc(doc(db, path), {
          id,
          userId: user.uid,
          ...normalized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
        return { error: null, item: created };
      } catch (error) {
        const message = reportFirestoreError(error, OperationType.CREATE, path);
        return { error: message };
      }
    },
    [user, reportFirestoreError]
  );

  const deleteCustomItem = useCallback(
    async (id: string): Promise<void> => {
      setActionError(null);
      if (!user) {
        setCustomItems((previous) => previous.filter((item) => item.id !== id));
        return;
      }
      const path = `users/${user.uid}/customItems/${id}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        reportFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const savePersonalMealRoutine = useCallback(
    async (draft: Omit<PersonalMealRoutine, 'id'> & { id?: string }): Promise<string | null> => {
      setActionError(null);
      const routine: PersonalMealRoutine = {
        ...draft,
        id: draft.id || generateSafeId('routine'),
        name: draft.name.trim().slice(0, 80),
        daysOfWeek: [...new Set(draft.daysOfWeek)].sort((a, b) => a - b),
        items: draft.items.map((item) => ({
          ...item,
          name: item.name.trim().slice(0, 120),
          unitLabel: item.unitLabel.trim().slice(0, 32),
        })),
      };
      const validationError = validatePersonalMealRoutine(routine);
      if (validationError) {
        setActionError(validationError);
        return validationError;
      }

      if (!user) {
        setPersonalMealRoutines((previous) => {
          const next = [...previous.filter((item) => item.id !== routine.id), routine]
            .sort((a, b) => a.timeStr.localeCompare(b.timeStr) || a.name.localeCompare(b.name, 'fr'));
          writeLocalJson(STORAGE_MEAL_ROUTINES_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/mealRoutines/${routine.id}`;
      try {
        const routineRef = doc(db, path);
        const existing = await getDoc(routineRef);
        if (existing.exists()) {
          await updateDoc(routineRef, {
            name: routine.name,
            mealMoment: routine.mealMoment,
            daysOfWeek: routine.daysOfWeek,
            timeStr: routine.timeStr,
            enabled: routine.enabled,
            items: routine.items,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(routineRef, {
            id: routine.id,
            userId: user.uid,
            name: routine.name,
            mealMoment: routine.mealMoment,
            daysOfWeek: routine.daysOfWeek,
            timeStr: routine.timeStr,
            enabled: routine.enabled,
            items: routine.items,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const deletePersonalMealRoutine = useCallback(
    async (routineId: string): Promise<string | null> => {
      setActionError(null);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(routineId)) return 'Identifiant de routine invalide.';
      if (!user) {
        setPersonalMealRoutines((previous) => {
          const next = previous.filter((routine) => routine.id !== routineId);
          writeLocalJson(STORAGE_MEAL_ROUTINES_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/mealRoutines/${routineId}`;
      try {
        await deleteDoc(doc(db, path));
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const setSuggestionFeedback = useCallback(
    async (feedback: SuggestionFeedback): Promise<string | null> => {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(feedback.id)
        || !feedback.itemKey || feedback.itemKey.length > 128
        || !feedback.itemName.trim() || feedback.itemName.length > 120
        || !['food', 'drink'].includes(feedback.category)
        || !['breakfast', 'lunch', 'snack', 'dinner'].includes(feedback.mealMoment)
        || !/^\d{4}-\d{2}-\d{2}$/.test(feedback.referenceDateKey)
        || !Number.isFinite(feedback.predictionScore) || feedback.predictionScore < 0 || feedback.predictionScore > 100
        || !['strong', 'moderate', 'low'].includes(feedback.predictionLevel)
        || !['relevant', 'irrelevant'].includes(feedback.vote)) {
        return 'Cet avis de suggestion est invalide.';
      }

      if (!user) {
        setSuggestionFeedbackState((previous) => {
          const next = [...previous.filter((item) => item.id !== feedback.id), feedback];
          writeLocalJson(STORAGE_SUGGESTION_FEEDBACK_KEY, next);
          return next;
        });
        return null;
      }

      const path = `users/${user.uid}/suggestionFeedback/${feedback.id}`;
      try {
        const feedbackRef = doc(db, path);
        const existing = await getDoc(feedbackRef);
        if (existing.exists()) {
          await updateDoc(feedbackRef, {
            predictionScore: feedback.predictionScore,
            predictionLevel: feedback.predictionLevel,
            vote: feedback.vote,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(feedbackRef, {
            id: feedback.id,
            userId: user.uid,
            itemKey: feedback.itemKey,
            itemName: feedback.itemName.trim(),
            category: feedback.category,
            mealMoment: feedback.mealMoment,
            referenceDateKey: feedback.referenceDateKey,
            predictionScore: feedback.predictionScore,
            predictionLevel: feedback.predictionLevel,
            vote: feedback.vote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const updateSettings = useCallback(
    async (next: UserSettings): Promise<string | null> => {
      setActionError(null);
      const calorieGoal = Math.round(next.dailyCalorieGoal);
      const hydrationGoal = Math.round(next.dailyHydrationGoalMl);
      if (calorieGoal < 500 || calorieGoal > 10000) {
        return "L'objectif calorique doit être compris entre 500 et 10 000 kcal.";
      }
      if (hydrationGoal < 250 || hydrationGoal > 10000) {
        return "L'objectif hydrique doit être compris entre 250 et 10 000 ml.";
      }

      const updated = { dailyCalorieGoal: calorieGoal, dailyHydrationGoalMl: hydrationGoal };
      if (!user) {
        setSettings(updated);
        writeLocalJson(STORAGE_SETTINGS_KEY, updated);
        return null;
      }

      const path = `users/${user.uid}`;
      try {
        await setDoc(
          doc(db, path),
          {
            userId: user.uid,
            ...updated,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setSettings(updated);
        writeLocalJson(STORAGE_SETTINGS_KEY, updated);
        return null;
      } catch (error) {
        return reportFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user, reportFirestoreError]
  );

  const importLocalEntriesToCloud = useCallback(async (): Promise<number> => {
    if (!user) return 0;

    const uid = user.uid;
    const rootPath = 'users/' + uid;
    const entriesPath = rootPath + '/entries';
    const mealsPath = rootPath + '/meals';
    const itemsPath = rootPath + '/customItems';
    const feedbackPath = rootPath + '/suggestionFeedback';
    const routinesPath = rootPath + '/mealRoutines';

    // Capture local data synchronously before cloud listeners can refresh the UI.
    const localEntries = readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []);
    const localMeals = readLocalJson<MealRecord[]>(STORAGE_MEALS_KEY, []);
    const localItems = readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, []);
    const localFeedback = readLocalJson<SuggestionFeedback[]>(STORAGE_SUGGESTION_FEEDBACK_KEY, []);
    const localRoutines = readLocalJson<PersonalMealRoutine[]>(STORAGE_MEAL_ROUTINES_KEY, []);

    setSyncingData(true);
    setActionError(null);

    try {
      // Read every collection before the first write. A failed cloud read must
      // never be interpreted as an empty account and must never trigger uploads.
      const [cloudEntries, cloudMeals, cloudItems, cloudFeedback, cloudRoutines] = await Promise.all([
        getDocs(query(collection(db, entriesPath), where('userId', '==', uid))),
        getDocs(query(collection(db, mealsPath), where('userId', '==', uid))),
        getDocs(query(collection(db, itemsPath), where('userId', '==', uid))),
        getDocs(query(collection(db, feedbackPath), where('userId', '==', uid))),
        getDocs(query(collection(db, routinesPath), where('userId', '==', uid))),
      ]);

      const idSet = (snapshot: QuerySnapshot<DocumentData>) => new Set(snapshot.docs.map((item) => item.id));
      const validMeals = localMeals.filter((meal) =>
        meal && typeof meal.id === 'string' && !meal.id.startsWith('seed_')
        && typeof meal.name === 'string' && meal.name.trim().length > 0
        && /^\\d{4}-\\d{2}-\\d{2}$/.test(meal.dateKey)
        && /^([01]\\d|2[0-3]):[0-5]\\d$/.test(meal.timeStr)
        && ['breakfast', 'lunch', 'snack', 'dinner'].includes(meal.mealMoment)
      );
      const mealIdMap = new Map(validMeals.map((meal) => [meal.id, toCloudDocumentId(meal.id)]));

      const validEntries = localEntries.filter((entry) =>
        entry && typeof entry.id === 'string' && !entry.id.startsWith('seed_')
      );
      const entryPayload = (entry: IntakeEntry, id: string): NewEntryPayload => {
        const payload: NewEntryPayload = {
          name: entry.name,
          category: entry.category,
          mealMoment: entry.mealMoment,
          dateKey: entry.dateKey,
          timeStr: entry.timeStr,
          quantity: entry.quantity,
          unitLabel: entry.unitLabel,
          unitWeight: entry.unitWeight,
          weightMode: entry.weightMode,
          totalWeight: entry.totalWeight,
          kcalPer100: entry.kcalPer100,
          totalCalories: entry.totalCalories,
          ...(entry.mealId ? { mealId: mealIdMap.get(entry.mealId) || toCloudDocumentId(entry.mealId) } : {}),
          ...(entry.micronutrientsPer100 ? { micronutrientsPer100: entry.micronutrientsPer100 } : {}),
          ...(entry.macronutrientsPer100 ? { macronutrientsPer100: entry.macronutrientsPer100 } : {}),
          ...(entry.additionalNutrientsPer100 ? { additionalNutrientsPer100: entry.additionalNutrientsPer100 } : {}),
          ...(entry.nutritionSource ? { nutritionSource: entry.nutritionSource } : {}),
          ...(entry.nutritionSourceReference ? { nutritionSourceReference: entry.nutritionSourceReference } : {}),
          ...(entry.nutritionRetrievedAt ? { nutritionRetrievedAt: entry.nutritionRetrievedAt } : {}),
        };
        const validationError = validateEntryInput({ id, ...payload });
        if (validationError) throw new Error('Prise locale invalide (' + entry.id + ') : ' + validationError);
        return payload;
      };

      const validItems = localItems.filter((item) => {
        if (!item || typeof item.id !== 'string' || item.id.startsWith('seed_')) return false;
        const validationError = validateCustomItemInput({
          name: item.name,
          category: item.category,
          unitLabel: item.unitLabel,
          defaultWeightPerUnit: item.defaultWeightPerUnit,
          kcalPer100: item.kcalPer100,
          ...(item.additionalNutrientsPer100 ? { additionalNutrientsPer100: item.additionalNutrientsPer100 } : {}),
        });
        if (validationError) throw new Error('Aliment personnalisé invalide (' + item.id + ') : ' + validationError);
        return true;
      });

      const validFeedback = localFeedback.filter((feedback) =>
        feedback && typeof feedback.id === 'string' && !feedback.id.startsWith('seed_')
        && /^[a-zA-Z0-9_-]{1,128}$/.test(feedback.id)
        && Boolean(feedback.itemKey) && feedback.itemKey.length <= 128
        && Boolean(feedback.itemName?.trim()) && feedback.itemName.length <= 120
        && ['food', 'drink'].includes(feedback.category)
        && ['breakfast', 'lunch', 'snack', 'dinner'].includes(feedback.mealMoment)
        && /^\\d{4}-\\d{2}-\\d{2}$/.test(feedback.referenceDateKey)
        && Number.isFinite(feedback.predictionScore) && feedback.predictionScore >= 0 && feedback.predictionScore <= 100
        && ['strong', 'moderate', 'low'].includes(feedback.predictionLevel)
        && ['relevant', 'irrelevant'].includes(feedback.vote)
      );
      const validRoutines = localRoutines.filter((routine) =>
        routine && typeof routine.id === 'string' && !routine.id.startsWith('seed_')
        && !validatePersonalMealRoutine(routine)
      );

      const writeMissing = async <T extends { id?: unknown }>(
        path: string,
        records: readonly T[],
        existingIds: ReadonlySet<string>,
        makePayload: (record: T, id: string) => DocumentData,
      ): Promise<number> => {
        const missing = getMissingCloudRecords(records, existingIds);
        let written = 0;
        for (let offset = 0; offset < missing.length; offset += 400) {
          const batch = writeBatch(db);
          for (const item of missing.slice(offset, offset + 400)) {
            batch.set(doc(db, path, item.id), {
              ...makePayload(item.record, item.id),
              id: item.id,
              userId: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          written += Math.min(400, missing.length - offset);
        }
        return written;
      };

      let importedCount = 0;
      importedCount += await writeMissing(mealsPath, validMeals, idSet(cloudMeals), (meal) => ({
        name: meal.name.trim().slice(0, 80),
        mealMoment: meal.mealMoment,
        dateKey: meal.dateKey,
        timeStr: meal.timeStr,
      }));
      importedCount += await writeMissing(itemsPath, validItems, idSet(cloudItems), (item) => ({
        name: item.name.trim().slice(0, 120),
        category: item.category,
        unitLabel: item.unitLabel.trim().slice(0, 32),
        defaultWeightPerUnit: item.defaultWeightPerUnit,
        kcalPer100: item.kcalPer100,
        additionalNutrientsPer100: item.additionalNutrientsPer100 || {},
        ...(item.micronutrientsPer100 ? { micronutrientsPer100: item.micronutrientsPer100 } : {}),
        ...(item.macronutrientsPer100 ? { macronutrientsPer100: item.macronutrientsPer100 } : {}),
        ...(item.nutritionSource ? { nutritionSource: item.nutritionSource } : {}),
        ...(item.nutritionSourceReference ? { nutritionSourceReference: item.nutritionSourceReference } : {}),
        ...(item.nutritionRetrievedAt ? { nutritionRetrievedAt: item.nutritionRetrievedAt } : {}),
      }));
      importedCount += await writeMissing(feedbackPath, validFeedback, idSet(cloudFeedback), (feedback) => ({
        itemKey: feedback.itemKey,
        itemName: feedback.itemName.trim(),
        category: feedback.category,
        mealMoment: feedback.mealMoment,
        referenceDateKey: feedback.referenceDateKey,
        predictionScore: feedback.predictionScore,
        predictionLevel: feedback.predictionLevel,
        vote: feedback.vote,
      }));
      importedCount += await writeMissing(routinesPath, validRoutines, idSet(cloudRoutines), (routine) => ({
        name: routine.name,
        mealMoment: routine.mealMoment,
        daysOfWeek: routine.daysOfWeek,
        timeStr: routine.timeStr,
        enabled: routine.enabled,
        items: routine.items,
      }));
      importedCount += await writeMissing(entriesPath, validEntries, idSet(cloudEntries), (entry) => {
        const id = toCloudDocumentId(entry.id as string);
        return entryPayload(entry as IntakeEntry, id) as unknown as DocumentData;
      });

      // Refresh local backup from the complete cloud collections after the merge.
      // This is what makes a later sign-out safe and avoids re-importing stale copies.
      const [allEntries, allMeals, allItems, allFeedback, allRoutines] = await Promise.all([
        getDocs(query(collection(db, entriesPath), where('userId', '==', uid))),
        getDocs(query(collection(db, mealsPath), where('userId', '==', uid))),
        getDocs(query(collection(db, itemsPath), where('userId', '==', uid))),
        getDocs(query(collection(db, feedbackPath), where('userId', '==', uid))),
        getDocs(query(collection(db, routinesPath), where('userId', '==', uid))),
      ]);
      if (auth.currentUser?.uid === uid) {
        writeLocalJson(STORAGE_ENTRIES_KEY, allEntries.docs.map(toIntakeEntry));
        writeLocalJson(STORAGE_MEALS_KEY, allMeals.docs.map((item) => ({
          id: item.id,
          name: String(item.data().name ?? ''),
          mealMoment: item.data().mealMoment as MealRecord['mealMoment'],
          dateKey: String(item.data().dateKey ?? ''),
          timeStr: String(item.data().timeStr ?? ''),
        })));
        writeLocalJson(STORAGE_CUSTOM_ITEMS_KEY, allItems.docs.map((item) => ({
          id: item.id,
          name: String(item.data().name ?? ''),
          category: item.data().category === 'drink' ? 'drink' : 'food',
          unitLabel: String(item.data().unitLabel ?? ''),
          defaultWeightPerUnit: Number(item.data().defaultWeightPerUnit),
          kcalPer100: Number(item.data().kcalPer100),
          ...(item.data().additionalNutrientsPer100 && typeof item.data().additionalNutrientsPer100 === 'object' ? { additionalNutrientsPer100: item.data().additionalNutrientsPer100 as Record<string, number> } : {}),
          ...(item.data().micronutrientsPer100 && typeof item.data().micronutrientsPer100 === 'object' ? { micronutrientsPer100: item.data().micronutrientsPer100 as CatalogItem['micronutrientsPer100'] } : {}),
          ...(item.data().macronutrientsPer100 && typeof item.data().macronutrientsPer100 === 'object' ? { macronutrientsPer100: item.data().macronutrientsPer100 as CatalogItem['macronutrientsPer100'] } : {}),
          ...(typeof item.data().nutritionSource === 'string' ? { nutritionSource: item.data().nutritionSource as CatalogItem['nutritionSource'] } : {}),
          ...(typeof item.data().nutritionSourceReference === 'string' ? { nutritionSourceReference: item.data().nutritionSourceReference } : {}),
          ...(typeof item.data().nutritionRetrievedAt === 'string' ? { nutritionRetrievedAt: item.data().nutritionRetrievedAt } : {}),
          isCustom: true,
        })));
        writeLocalJson(STORAGE_SUGGESTION_FEEDBACK_KEY, allFeedback.docs.map((item) => ({
          id: item.id,
          itemKey: String(item.data().itemKey),
          itemName: String(item.data().itemName),
          category: item.data().category === 'drink' ? 'drink' : 'food',
          mealMoment: item.data().mealMoment as SuggestionFeedback['mealMoment'],
          referenceDateKey: String(item.data().referenceDateKey),
          predictionScore: Number(item.data().predictionScore),
          predictionLevel: item.data().predictionLevel as SuggestionFeedback['predictionLevel'],
          vote: item.data().vote as SuggestionFeedback['vote'],
        })));
        writeLocalJson(STORAGE_MEAL_ROUTINES_KEY, allRoutines.docs.map((item) => ({
          id: item.id,
          name: String(item.data().name ?? ''),
          mealMoment: item.data().mealMoment as PersonalMealRoutine['mealMoment'],
          daysOfWeek: Array.isArray(item.data().daysOfWeek) ? item.data().daysOfWeek.map(Number) : [],
          timeStr: String(item.data().timeStr ?? ''),
          enabled: item.data().enabled === true,
          items: Array.isArray(item.data().items) ? item.data().items as PersonalMealRoutine['items'] : [],
        })));
      }

      console.info('[EAT][SYNC] initial-merge-completed', {
        uidSuffix: uid.slice(-6),
        importedCount,
        localEntries: validEntries.length,
        localMeals: validMeals.length,
        localCustomItems: validItems.length,
        localFeedback: validFeedback.length,
        localRoutines: validRoutines.length,
      });
      return importedCount;
    } catch (error) {
      const message = reportFirestoreError(error, OperationType.WRITE, rootPath);
      throw new Error(message);
    } finally {
      setSyncingData(false);
    }
  }, [user, reportFirestoreError]);

  // Merge personal local records automatically after Google authentication.
  // Stable ids make this safe to repeat across tabs and devices.
  useEffect(() => {
    if (!authReady || !user) return;
    void importLocalEntriesToCloud().catch(() => {
      // The store exposes the actionable Firestore error; local data is retained.
    });
  }, [authReady, user, importLocalEntriesToCloud]);

  // Export every cloud page, not only the first 300 entries currently shown in the journal.
  const exportAllEntries = useCallback(async (): Promise<IntakeEntry[]> => {
    if (!user) return entries;

    const entriesPath = `users/${user.uid}/entries`;
    const exported: IntakeEntry[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

    try {
      while (true) {
        const pageSnapshot: QuerySnapshot<DocumentData> = await getDocs(
          query(
            collection(db, entriesPath),
            where('userId', '==', user.uid),
            orderBy('dateKey', 'desc'),
            orderBy('timeStr', 'desc'),
            ...(cursor ? [startAfter(cursor)] : []),
            limit(PAGE_SIZE)
          )
        );

        exported.push(...pageSnapshot.docs.map(toIntakeEntry));
        const lastDocument: QueryDocumentSnapshot<DocumentData> | undefined = pageSnapshot.docs.at(-1);
        if (pageSnapshot.size < PAGE_SIZE || !lastDocument) break;
        cursor = lastDocument;
      }

      return exported;
    } catch (error) {
      throw new Error(reportFirestoreError(error, OperationType.LIST, entriesPath));
    }
  }, [user, entries, reportFirestoreError]);

  const clearLocalDemoData = useCallback((): number => {
    // Remove demo rows from this device's backup only. Never issue Firestore deletes.
    const localEntries = readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, entries);
    const localResult = removeDemoEntries(localEntries);
    const visibleResult = removeDemoEntries(entries);
    const olderResult = removeDemoEntries(olderEntries);

    setEntries(visibleResult.remaining);
    setOlderEntries(olderResult.remaining);
    writeLocalJson(STORAGE_ENTRIES_KEY, localResult.remaining);

    // Keep the seed marker set: clearing examples must not recreate them on reload.
    try {
      localStorage.setItem(STORAGE_SEEDED_KEY, '1');
    } catch {
      // Ignore storage access failures; the in-memory journal is still cleared.
    }

    return Math.max(localResult.removedCount, visibleResult.removedCount + olderResult.removedCount);
  }, [entries, olderEntries]);

  const handleSignIn = useCallback(async () => {
    setActionError(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      setActionError(getFriendlyError(error));
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setActionError(null);
    try {
      await signOutAccount();
      setSuggestionFeedbackState(readLocalJson<SuggestionFeedback[]>(STORAGE_SUGGESTION_FEEDBACK_KEY, []));
      setEntries(readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []));
      setOlderEntries([]);
      setCustomItems(readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, []));
      setPersonalMealRoutines(readLocalJson<PersonalMealRoutine[]>(STORAGE_MEAL_ROUTINES_KEY, []));
      setMeals(readLocalJson<MealRecord[]>(STORAGE_MEALS_KEY, []));
      setSettings(readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS));
    } catch (error) {
      setActionError(getFriendlyError(error));
    }
  }, []);

  const allEntries = useMemo(() => {
    // Older pages can overlap with the live first page when a new entry
    // moves the page boundary. Keep one copy and prefer the live document.
    const merged = new Map(olderEntries.map((entry) => [entry.id, entry]));
    for (const entry of entries) merged.set(entry.id, entry);
    return [...merged.values()].sort(
      (a, b) => b.dateKey.localeCompare(a.dateKey) || b.timeStr.localeCompare(a.timeStr)
    );
  }, [entries, olderEntries]);

  return {
    authReady,
    user,
    loadingCloud,
    syncingData,
    loadingMoreEntries,
    hasMoreEntries,
    actionError,
    entries: allEntries,
    customItems,
    settings,
    suggestionFeedback,
    setSuggestionFeedback,
    loadMoreEntries,
    addEntry,
    addEntries,
    meals,
    createMeal,
    updateMeal,
    deleteMeal,
    personalMealRoutines,
    savePersonalMealRoutine,
    deletePersonalMealRoutine,
    updateEntry,
    deleteEntry,
    addCustomItem,
    deleteCustomItem,
    updateSettings,
    importLocalEntriesToCloud,
    exportAllEntries,
    clearLocalDemoData,
    handleSignIn,
    handleSignOut,
  };
}
