import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from '../lib/firebase';
import type { CatalogItem, IntakeEntry, UserSettings } from '../types/nutrition';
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
const STORAGE_SEEDED_KEY = 'carnetcal_seeded_v1';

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
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export interface NewEntryPayload {
  name: string;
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
}

export interface NewCustomItemPayload {
  name: string;
  category: CatalogItem['category'];
  unitLabel: string;
  defaultWeightPerUnit: number;
  kcalPer100: number;
}

export function useNutritionStore() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [entries, setEntries] = useState<IntakeEntry[]>(() => {
    const seeded = localStorage.getItem(STORAGE_SEEDED_KEY);
    if (!seeded) {
      const initial = createDeterministicSeedEntries(formatLocalDateKey(new Date()));
      writeLocalJson(STORAGE_ENTRIES_KEY, initial);
      try {
        localStorage.setItem(STORAGE_SEEDED_KEY, '1');
      } catch {
        // ignore
      }
      return initial;
    }
    return readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []);
  });

  const [customItems, setCustomItems] = useState<CatalogItem[]>(() =>
    readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, [])
  );

  const [settings, setSettings] = useState<UserSettings>(() =>
    readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS)
  );

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Persist local mode whenever user is signed out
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

  // Subscribe to Firestore when signed in
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;
    setLoadingCloud(true);

    const settingsRef = doc(db, 'users', uid);
    void (async () => {
      try {
        const snap = await getDoc(settingsRef);
        if (snap.exists()) {
          const data = snap.data();
          setSettings({
            dailyCalorieGoal: Number(data.dailyCalorieGoal) || DEFAULT_SETTINGS.dailyCalorieGoal,
            dailyHydrationGoalMl:
              Number(data.dailyHydrationGoalMl) || DEFAULT_SETTINGS.dailyHydrationGoalMl,
          });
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
        try {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    })();

    const entriesPath = `users/${uid}/entries`;
    const entriesQuery = query(
      collection(db, entriesPath),
      where('userId', '==', uid),
      limit(300)
    );

    const unsubEntries = onSnapshot(
      entriesQuery,
      (snapshot) => {
        const loaded: IntakeEntry[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: String(data.userId),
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
          };
        });
        setEntries(loaded);
        setLoadingCloud(false);
      },
      (error) => {
        setLoadingCloud(false);
        try {
          handleFirestoreError(error, OperationType.LIST, entriesPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    );

    const itemsPath = `users/${uid}/customItems`;
    const itemsQuery = query(
      collection(db, itemsPath),
      where('userId', '==', uid),
      limit(100)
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
            isCustom: true,
          };
        });
        setCustomItems(loaded);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, itemsPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    );

    return () => {
      unsubEntries();
      unsubItems();
    };
  }, [authReady, user]);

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
        setEntries((prev) => {
          const next = [{ id, ...normalized }, ...prev];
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
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user]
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
        setEntries((prev) => {
          const next = prev.map((item) => (item.id === id ? { ...item, ...normalized } : item));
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
        return null;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteEntry = useCallback(
    async (id: string): Promise<void> => {
      setActionError(null);
      if (!user) {
        setEntries((prev) => {
          const next = prev.filter((item) => item.id !== id);
          writeLocalJson(STORAGE_ENTRIES_KEY, next);
          return next;
        });
        return;
      }

      const path = `users/${user.uid}/entries/${id}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user]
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

      const id = generateSafeId('item');
      const created: CatalogItem = {
        id,
        ...normalized,
        isCustom: true,
      };

      if (!user) {
        setCustomItems((prev) => [created, ...prev]);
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
        });
        return { error: null, item: created };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const deleteCustomItem = useCallback(
    async (id: string): Promise<void> => {
      setActionError(null);
      if (!user) {
        setCustomItems((prev) => prev.filter((item) => item.id !== id));
        return;
      }
      const path = `users/${user.uid}/customItems/${id}`;
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [user]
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

      if (!user) {
        setSettings({ dailyCalorieGoal: calorieGoal, dailyHydrationGoalMl: hydrationGoal });
        return null;
      }

      const path = `users/${user.uid}`;
      try {
        await setDoc(
          doc(db, path),
          {
            userId: user.uid,
            dailyCalorieGoal: calorieGoal,
            dailyHydrationGoalMl: hydrationGoal,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setSettings({ dailyCalorieGoal: calorieGoal, dailyHydrationGoalMl: hydrationGoal });
        return null;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [user]
  );

  const importLocalEntriesToCloud = useCallback(async (): Promise<number> => {
    if (!user) return 0;
    const localEntries = readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []);
    const toImport = localEntries.slice(0, 20);
    if (toImport.length === 0) return 0;

    const batch = writeBatch(db);
    for (const entry of toImport) {
      const safeId = generateSafeId('imp');
      const ref = doc(db, `users/${user.uid}/entries/${safeId}`);
      batch.set(ref, {
        id: safeId,
        userId: user.uid,
        name: entry.name.trim().slice(0, 120),
        category: entry.category,
        mealMoment: entry.mealMoment,
        dateKey: entry.dateKey,
        timeStr: entry.timeStr,
        quantity: entry.quantity,
        unitLabel: entry.unitLabel.trim().slice(0, 32),
        unitWeight: entry.unitWeight,
        weightMode: entry.weightMode,
        totalWeight: entry.totalWeight,
        kcalPer100: entry.kcalPer100,
        totalCalories: entry.totalCalories,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
      return toImport.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/entries`);
    }
  }, [user]);

  const resetLocalDemoData = useCallback(() => {
    if (user) return;
    const fresh = createDeterministicSeedEntries(formatLocalDateKey(new Date()));
    setEntries(fresh);
    setCustomItems([]);
    setSettings(DEFAULT_SETTINGS);
    writeLocalJson(STORAGE_ENTRIES_KEY, fresh);
    writeLocalJson(STORAGE_CUSTOM_ITEMS_KEY, []);
    writeLocalJson(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS);
  }, [user]);

  const handleSignIn = useCallback(async () => {
    setActionError(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Connexion annulée.';
      setActionError(msg);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setActionError(null);
    await signOutAccount();
    setEntries(readLocalJson<IntakeEntry[]>(STORAGE_ENTRIES_KEY, []));
    setCustomItems(readLocalJson<CatalogItem[]>(STORAGE_CUSTOM_ITEMS_KEY, []));
    setSettings(readLocalJson<UserSettings>(STORAGE_SETTINGS_KEY, DEFAULT_SETTINGS));
  }, []);

  return {
    authReady,
    user,
    loadingCloud,
    actionError,
    entries,
    customItems,
    settings,
    addEntry,
    updateEntry,
    deleteEntry,
    addCustomItem,
    deleteCustomItem,
    updateSettings,
    importLocalEntriesToCloud,
    resetLocalDemoData,
    handleSignIn,
    handleSignOut,
  };
}
