import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';

const projectId = 'demo-eat-rules';
let testEnv;

before(async () => {
  const rules = await readFile(new URL('../firestore.rules', import.meta.url), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

function entryData(id, overrides = {}) {
  const serverTime = serverTimestamp();
  return {
    id,
    userId: 'user_1',
    name: 'Pomme',
    category: 'food',
    mealMoment: 'snack',
    dateKey: '2026-12-10',
    timeStr: '10:30',
    quantity: 1,
    unitLabel: 'pièce',
    unitWeight: 150,
    weightMode: 'auto',
    totalWeight: 150,
    kcalPer100: 52,
    totalCalories: 78,
    createdAt: serverTime,
    updatedAt: serverTime,
    ...overrides,
  };
}

function routineData(id, overrides = {}) {
  const serverTime = serverTimestamp();
  return {
    id,
    userId: 'user_1',
    name: 'Petit-déjeuner habituel',
    mealMoment: 'breakfast',
    daysOfWeek: [1, 2, 3, 4, 5],
    timeStr: '08:00',
    enabled: true,
    items: [{
      id: 'routine_item_pomme',
      catalogItemId: 'cat_pomme',
      name: 'Pomme',
      category: 'food',
      quantity: 1,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto',
      manualWeight: null,
      kcalPer100: 52,
      micronutrientsPer100: { calcium: 12 },
      macronutrientsPer100: { proteins: 3 },
      additionalNutrientsPer100: { vitaminC: 1 },
    }],
    createdAt: serverTime,
    updatedAt: serverTime,
    ...overrides,
  };
}

function mealData(id, overrides = {}) {
  const serverTime = serverTimestamp();
  return {
    id,
    userId: 'user_1',
    name: 'Déjeuner',
    mealMoment: 'lunch',
    dateKey: '2026-12-20',
    timeStr: '12:30',
    createdAt: serverTime,
    updatedAt: serverTime,
    ...overrides,
  };
}

function customItemData(id, overrides = {}) {
  const serverTime = serverTimestamp();
  return {
    id,
    userId: 'user_1',
    name: 'Granola maison',
    category: 'food',
    unitLabel: 'portion',
    defaultWeightPerUnit: 45,
    kcalPer100: 420,
    additionalNutrientsPer100: {},
    createdAt: serverTime,
    updatedAt: serverTime,
    ...overrides,
  };
}

function signedInDb(uid = 'user_1', emailVerified = true) {
  return testEnv.authenticatedContext(uid, { email_verified: emailVerified }).firestore();
}

test('un utilisateur non authentifié ne peut pas créer une prise', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(
    setDoc(doc(db, 'users/user_1/entries/entry_1'), entryData('entry_1'))
  );
});

test('un utilisateur vérifié peut créer, lire et lister ses prises', async () => {
  const db = signedInDb();
  const path = 'users/user_1/entries/entry_1';
  await assertSucceeds(setDoc(doc(db, path), entryData('entry_1')));
  await assertSucceeds(getDoc(doc(db, path)));

  const page = query(
    collection(db, 'users/user_1/entries'),
    where('userId', '==', 'user_1'),
    orderBy('dateKey', 'desc'),
    orderBy('timeStr', 'desc'),
    limit(300)
  );
  const snapshot = await assertSucceeds(getDocs(page));
  assert.equal(snapshot.size, 1);
});

test('un utilisateur ne peut pas lire ni écrire dans le compte d’un autre', async () => {
  const ownerDb = signedInDb('user_1');
  await assertSucceeds(
    setDoc(doc(ownerDb, 'users/user_1/entries/entry_private'), entryData('entry_private'))
  );

  const otherDb = signedInDb('user_2');
  await assertFails(getDoc(doc(otherDb, 'users/user_1/entries/entry_private')));
  await assertFails(
    setDoc(
      doc(otherDb, 'users/user_1/entries/entry_attack'),
      entryData('entry_attack', { userId: 'user_2' })
    )
  );
});

test('un compte dont l’adresse e-mail n’est pas vérifiée ne peut pas écrire', async () => {
  const db = signedInDb('user_unverified', false);
  await assertFails(
    setDoc(
      doc(db, 'users/user_unverified/entries/entry_1'),
      entryData('entry_1', { userId: 'user_unverified' })
    )
  );
});

test('les champs supplémentaires et les identités falsifiées sont refusés', async () => {
  const db = signedInDb();
  await assertFails(
    setDoc(
      doc(db, 'users/user_1/entries/entry_shadow'),
      entryData('entry_shadow', { isAdmin: true })
    )
  );
  await assertFails(
    setDoc(
      doc(db, 'users/user_1/entries/entry_spoof'),
      entryData('entry_spoof', { userId: 'user_2' })
    )
  );
});

test('un horodatage client falsifié est refusé', async () => {
  const db = signedInDb();
  await assertFails(
    setDoc(
      doc(db, 'users/user_1/entries/entry_old_timestamp'),
      entryData('entry_old_timestamp', {
        createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00.000Z')),
      })
    )
  );
});


test('un utilisateur vérifié peut créer un repas daté et lui rattacher des aliments', async () => {
  const db = signedInDb();
  const mealRef = doc(db, 'users/user_1/meals/meal_lunch');
  await assertSucceeds(setDoc(mealRef, mealData('meal_lunch')));
  const storedMeal = await assertSucceeds(getDoc(mealRef));
  assert.equal(storedMeal.data().dateKey, '2026-12-20');

  await assertSucceeds(setDoc(
    doc(db, 'users/user_1/entries/entry_in_meal'),
    entryData('entry_in_meal', { mealId: 'meal_lunch', dateKey: '2026-12-20', mealMoment: 'lunch' })
  ));
  await assertFails(setDoc(
    doc(db, 'users/user_1/entries/entry_bad_meal'),
    entryData('entry_bad_meal', { mealId: 'invalid meal id' })
  ));

  await assertSucceeds(updateDoc(mealRef, {
    name: 'Déjeuner modifié',
    dateKey: '2026-12-21',
    timeStr: '13:00',
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(db, 'users/user_1/entries/entry_in_meal'), {
    dateKey: '2026-12-21',
    timeStr: '13:00',
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(deleteDoc(doc(db, 'users/user_1/entries/entry_in_meal')));
  await assertSucceeds(deleteDoc(mealRef));
});

test('les repas restent privés et leur date est obligatoire', async () => {
  const ownerDb = signedInDb();
  await assertSucceeds(setDoc(
    doc(ownerDb, 'users/user_1/meals/meal_private'),
    mealData('meal_private')
  ));
  const otherDb = signedInDb('user_2');
  await assertFails(getDoc(doc(otherDb, 'users/user_1/meals/meal_private')));
  await assertFails(setDoc(
    doc(ownerDb, 'users/user_1/meals/meal_without_date'),
    mealData('meal_without_date', { dateKey: null })
  ));
});

test('un utilisateur vérifié peut créer, modifier, lister et supprimer ses routines', async () => {
  const db = signedInDb();
  const routineRef = doc(db, 'users/user_1/mealRoutines/routine_breakfast');
  await assertSucceeds(setDoc(routineRef, routineData('routine_breakfast')));
  const routines = await assertSucceeds(getDocs(query(
    collection(db, 'users/user_1/mealRoutines'),
    where('userId', '==', 'user_1')
  )));
  assert.equal(routines.size, 1);

  await assertSucceeds(updateDoc(routineRef, {
    name: 'Petit-déjeuner du mercredi',
    daysOfWeek: [1, 3],
    timeStr: '07:30',
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(deleteDoc(routineRef));
});

test('les routines restent privées et nécessitent une adresse vérifiée', async () => {
  const ownerDb = signedInDb('user_1');
  await assertSucceeds(setDoc(
    doc(ownerDb, 'users/user_1/mealRoutines/routine_private'),
    routineData('routine_private')
  ));

  const otherDb = signedInDb('user_2');
  await assertFails(getDoc(doc(otherDb, 'users/user_1/mealRoutines/routine_private')));
  await assertFails(setDoc(
    doc(otherDb, 'users/user_1/mealRoutines/routine_attack'),
    routineData('routine_attack', { userId: 'user_2' })
  ));

  const unverifiedDb = signedInDb('user_unverified', false);
  await assertFails(setDoc(
    doc(unverifiedDb, 'users/user_unverified/mealRoutines/routine_1'),
    routineData('routine_1', { userId: 'user_unverified' })
  ));
});

test('les routines refusent les horaires, jours, éléments et champs non conformes', async () => {
  const db = signedInDb();
  const base = 'users/user_1/mealRoutines';
  await assertFails(setDoc(
    doc(db, base, 'routine_bad_time'),
    routineData('routine_bad_time', { timeStr: '25:90' })
  ));
  await assertFails(setDoc(
    doc(db, base, 'routine_bad_day'),
    routineData('routine_bad_day', { daysOfWeek: [8] })
  ));
  await assertFails(setDoc(
    doc(db, base, 'routine_bad_item'),
    routineData('routine_bad_item', { items: [{
      id: 'routine_item_pomme',
      catalogItemId: 'cat_pomme',
      name: 'Pomme',
      category: 'food',
      quantity: -1,
      unitLabel: 'pièce',
      unitWeight: 150,
      weightMode: 'auto',
      manualWeight: null,
      kcalPer100: 52,
    }] })
  ));
  await assertFails(setDoc(
    doc(db, base, 'routine_extra_field'),
    routineData('routine_extra_field', { isAdmin: true })
  ));
});

test('le catalogue nutritionnel CIQUAL est public en lecture et protégé en écriture', async () => {
  const anonymousDb = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anonymousDb, 'foodCatalog/ciqual_123')));
  await assertFails(setDoc(doc(anonymousDb, 'foodCatalog/ciqual_fake'), {
    name: 'Faux aliment', foodCategory: 'fruit',
  }));
  const signedDb = signedInDb();
  await assertFails(setDoc(doc(signedDb, 'foodCatalog/ciqual_fake'), {
    name: 'Faux aliment', foodCategory: 'fruit',
  }));
});
test('les fiches du journal conservent les autres nutriments et refusent les structures invalides', async () => {
  const db = signedInDb();
  const path = 'users/user_1/entries/entry_nutrients';
  await assertSucceeds(setDoc(doc(db, path), entryData('entry_nutrients', {
    additionalNutrientsPer100: { ciqual_vitamine_c_100g: 45.2, ciqual_beta_carotene_100g: 12 },
    micronutrientsPer100: { calcium: 120, iron: 1.4 },
    macronutrientsPer100: { proteins: 3.2, carbohydrates: 12.5 },
  })));
  const stored = await assertSucceeds(getDoc(doc(db, path)));
  assert.equal(stored.data().additionalNutrientsPer100.ciqual_vitamine_c_100g, 45.2);
  assert.equal(stored.data().micronutrientsPer100.calcium, 120);
  assert.equal(stored.data().macronutrientsPer100.proteins, 3.2);
  await assertFails(setDoc(doc(db, 'users/user_1/entries/entry_bad_nutrients'), entryData('entry_bad_nutrients', {
    additionalNutrientsPer100: '45.2',
  })));
});

test('les aliments personnalisés synchronisent leurs nutriments et leur provenance', async () => {
  const db = signedInDb();
  const path = 'users/user_1/customItems/custom_granola';
  await assertSucceeds(setDoc(doc(db, path), customItemData('custom_granola', {
    micronutrientsPer100: { magnesium: 90, iron: 2.1 },
    macronutrientsPer100: { proteins: 11, fat: 14 },
    additionalNutrientsPer100: { vitaminC: 3.5 },
    nutritionSource: 'ciqual',
    nutritionSourceReference: 'Référence CIQUAL',
    nutritionRetrievedAt: '2026-12-22T10:00:00.000Z',
  })));
  const stored = await assertSucceeds(getDoc(doc(db, path)));
  assert.equal(stored.data().micronutrientsPer100.magnesium, 90);
  assert.equal(stored.data().macronutrientsPer100.proteins, 11);
  assert.equal(stored.data().nutritionSource, 'ciqual');
  await assertFails(setDoc(
    doc(db, 'users/user_1/customItems/custom_invalid'),
    customItemData('custom_invalid', { isAdmin: true })
  ));
});
