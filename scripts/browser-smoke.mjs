import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const baseURL = process.env.EAT_E2E_URL ?? 'http://127.0.0.1:4178';
const server = spawn('bun', ['run', 'vite', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, CI: 'true' },
});

let serverOutput = '';
server.stdout.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
server.stderr.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Vite exited before becoming ready.\n${serverOutput}`);
    }

    try {
      const response = await fetch(baseURL, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch {
      // The dev server is still starting.
    }
    await delay(500);
  }

  throw new Error(`Vite did not become ready at ${baseURL}.\n${serverOutput}`);
}

async function blockRemoteServices(page) {
  const blockedPatterns = [
    'https://firestore.googleapis.com/**',
    'https://identitytoolkit.googleapis.com/**',
    'https://securetoken.googleapis.com/**',
    'https://fonts.googleapis.com/**',
    'https://fonts.gstatic.com/**',
  ];
  for (const pattern of blockedPatterns) {
    await page.route(pattern, (route) => route.abort());
  }
}

async function assertNoHorizontalOverflow(page, label) {
  const measurements = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    const offenders = Array.from(document.querySelectorAll('body *'))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return {
          tag: element.tagName.toLowerCase(),
          id: element.id || null,
          className: typeof element.className === 'string' ? element.className.slice(0, 140) : '',
          text: element.textContent?.trim().replace(/\\s+/g, ' ').slice(0, 70) ?? '',
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          position: style.position,
        };
      })
      .filter((element) => element.right > viewport + 1 && element.width > 0 && element.position !== 'fixed')
      .sort((a, b) => b.right - a.right)
      .slice(0, 12);

    return {
      viewport,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      offenders,
    };
  });
  assert.ok(
    measurements.document <= measurements.viewport + 1
      && measurements.body <= measurements.viewport + 1,
    `${label}: horizontal overflow detected (${JSON.stringify(measurements)})`,
  );
}

async function assertAccessibleControls(page, label) {
  const unnamedButtons = await page.locator('button').evaluateAll((buttons) =>
    buttons
      .filter((button) => {
        const name = button.getAttribute('aria-label')?.trim()
          || button.getAttribute('aria-labelledby')?.trim()
          || button.getAttribute('title')?.trim()
          || button.textContent?.trim();
        return !name;
      })
      .map((button) => button.outerHTML.slice(0, 180)),
  );
  assert.deepEqual(unnamedButtons, [], `${label}: buttons without an accessible name`);

  const unnamedFields = await page.locator('input:not([type="hidden"]), select, textarea').evaluateAll((fields) =>
    fields
      .filter((field) => {
        const namedByAttribute = field.getAttribute('aria-label')?.trim()
          || field.getAttribute('aria-labelledby')?.trim();
        const labelled = field.labels && field.labels.length > 0;
        return !namedByAttribute && !labelled;
      })
      .map((field) => field.outerHTML.slice(0, 180)),
  );
  assert.deepEqual(unnamedFields, [], `${label}: form fields without an accessible label`);
}

async function preparePage(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await blockRemoteServices(page);
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible', timeout: 20000 });
  return { context, page, pageErrors };
}

async function testDesktop(browser) {
  const { context, page, pageErrors } = await preparePage(browser, { width: 1440, height: 1000 });
  try {
    await assertNoHorizontalOverflow(page, 'Accueil desktop');
    await assertAccessibleControls(page, 'Accueil desktop');
    const routinePanel = page.getByTestId('meal-routine-panel');
    await routinePanel.getByRole('heading', { name: 'Repas à reprendre' }).waitFor({ state: 'visible' });
    await routinePanel.getByText(/Après avoir noté au moins deux éléments/).waitFor({ state: 'visible' });

    const personalRoutines = page.getByTestId('personal-meal-routine-manager');
    await personalRoutines.getByRole('heading', { name: 'Mes routines personnelles' }).waitFor({ state: 'visible' });
    await personalRoutines.getByRole('button', { name: 'Créer une routine' }).click();
    const routineEditor = personalRoutines.getByTestId('personal-routine-editor');
    await routineEditor.getByLabel('Nom de la routine').fill('Petit-déjeuner test');
    await routineEditor.getByLabel('Moment du repas').selectOption('breakfast');
    await routineEditor.getByLabel('Heure prévue').fill('07:30');
    const routineDate = await page.getByLabel('Choisir une autre date').inputValue();
    const routineWeekday = await page.evaluate((dateKey) => {
      const [year, month, day] = dateKey.split('-').map(Number);
      return new Date(year, month - 1, day).getDay();
    }, routineDate);
    const routineWeekdayLabels = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
    const routineDayButton = routineEditor.getByRole('group', { name: 'Jours planifiés' })
      .getByRole('button', { name: routineWeekdayLabels[routineWeekday], exact: true });
    if (await routineDayButton.getAttribute('aria-pressed') !== 'true') await routineDayButton.click();

    const routineCatalog = routineEditor.getByRole('combobox', { name: 'Choisir un aliment ou une boisson' });
    await routineCatalog.selectOption({ index: 1 });
    const routineFoodName = (await routineCatalog.locator('option:checked').textContent()).split(' · ')[0];
    await routineEditor.getByRole('button', { name: 'Ajouter l’aliment à la routine' }).click();
    await routineEditor.getByRole('spinbutton', { name: new RegExp(`Quantité ${routineFoodName}`) }).fill('2');
    await routineEditor.getByRole('button', { name: 'Enregistrer la routine' }).click();
    await personalRoutines.getByRole('status').getByText('Routine enregistrée.').waitFor({ state: 'visible' });
    await personalRoutines.getByRole('heading', { name: 'Petit-déjeuner test' }).waitFor({ state: 'visible' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible', timeout: 20000 });
    const restoredRoutines = page.getByTestId('personal-meal-routine-manager');
    await restoredRoutines.getByRole('heading', { name: 'Petit-déjeuner test' }).waitFor({ state: 'visible' });

    await restoredRoutines.getByRole('button', { name: 'Modifier Petit-déjeuner test' }).click();
    const routineEditForm = restoredRoutines.getByTestId('personal-routine-editor');
    await routineEditForm.getByLabel('Nom de la routine').fill('Petit-déjeuner renommé');
    await routineEditForm.getByRole('button', { name: 'Enregistrer la routine' }).click();
    await restoredRoutines.getByRole('heading', { name: 'Petit-déjeuner renommé' }).waitFor({ state: 'visible' });
    await restoredRoutines.getByRole('button', { name: 'Ajouter au journal' }).click();
    await restoredRoutines.getByRole('status').getByText(/ajoutée à votre journal/).waitFor({ state: 'visible' });
    await page.locator('[data-testid="journal-entry-row"]').filter({ hasText: routineFoodName }).first().waitFor({ state: 'visible' });
    await restoredRoutines.getByRole('button', { name: 'Supprimer Petit-déjeuner renommé' }).click();
    await restoredRoutines.getByRole('button', { name: 'Confirmer' }).click();
    await restoredRoutines.getByRole('heading', { name: 'Petit-déjeuner renommé' }).waitFor({ state: 'hidden' });

    const dateButtons = page.getByRole('group', { name: 'Sélection rapide du jour' }).getByRole('button');
    await dateButtons.nth(5).click();
    await page.getByText('Repère calorique · Hier').waitFor({ state: 'visible' });
    await page.locator('section[aria-label="Résumé nutritionnel de la journée"]').getByText('Hier', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Afficher les dates suivantes' }).click();

    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await nav.getByRole('button', { name: 'Catalogue' }).click();
    await page.getByRole('heading', { name: 'Votre bibliothèque alimentaire' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Catalogue desktop');
    await assertAccessibleControls(page, 'Catalogue desktop');
    const catalogSearch = page.getByRole('searchbox', { name: 'Rechercher dans le catalogue' });
    await catalogSearch.fill('__aucun_resultat_carnetcal__');
    await page.getByRole('heading', { name: 'Aucun repère trouvé' }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Effacer les filtres' }).click();
    await page.getByRole('button', { name: 'Ajouter au journal' }).first().waitFor({ state: 'visible' });

    await nav.getByRole('button', { name: 'Tendances' }).click();
    await page.getByRole('heading', { name: 'Votre évolution' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Tendances desktop');
    await assertAccessibleControls(page, 'Tendances desktop');
    await page.getByRole('button', { name: '14 jours' }).click();
    await page.getByText('sur les 14 derniers jours').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: '7 jours' }).click();
    await page.getByText('sur les 7 derniers jours').waitFor({ state: 'visible' });

    await nav.getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Objectifs desktop');
    await assertAccessibleControls(page, 'Objectifs desktop');

    const appRoot = page.locator('#root > div[data-ux-profile]');
    const guidedContent = page.locator('[data-ux-display="guided"]').first();
    const detailedContent = page.locator('[data-ux-display="detailed"]').first();
    assert.equal(await appRoot.getAttribute('data-ux-profile'), 'guided', 'Guided mode should be the default.');
    await page.locator('#ux-profile-essential').check();
    assert.equal(await appRoot.getAttribute('data-ux-profile'), 'essential');
    assert.equal(await guidedContent.evaluate((element) => getComputedStyle(element).display), 'none');
    assert.equal(await detailedContent.evaluate((element) => getComputedStyle(element).display), 'none');

    await page.locator('#ux-profile-guided').check();
    assert.equal(await guidedContent.evaluate((element) => getComputedStyle(element).display), 'block');
    assert.equal(await detailedContent.evaluate((element) => getComputedStyle(element).display), 'none');

    await page.locator('#ux-profile-detailed').check();
    assert.equal(await guidedContent.evaluate((element) => getComputedStyle(element).display), 'none');
    assert.equal(await detailedContent.evaluate((element) => getComputedStyle(element).display), 'block');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(await page.locator('#root > div[data-ux-profile]').getAttribute('data-ux-profile'), 'detailed',
      'The selected UX profile should persist after a reload.');
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    await page.locator('#ux-profile-custom').check();

    // Reorder with the accessible controls and with native drag-and-drop.
    await page.getByRole('button', { name: 'Monter Ajout rapide' }).click();
    await page.locator('[data-order-option="goalSummary"]').dragTo(page.locator('[data-order-option="frequentItems"]'));
    await page.getByRole('button', { name: 'Monter Graphique hydrique' }).click();
    await page.getByRole('button', { name: 'Monter Hydratation moyenne' }).click();

    await page.locator('#ux-custom-journal-quickAdd').uncheck();
    await page.locator('#ux-custom-journal-dailySummary').uncheck();
    await page.locator('#ux-custom-charts-calories').uncheck();
    await page.locator('#ux-custom-indicators-avgCalories').uncheck();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(await page.locator('#root > div[data-ux-profile]').getAttribute('data-ux-profile'), 'custom',
      'The custom profile should persist after a reload.');
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('#ux-custom-journal-quickAdd').isChecked(), false,
      'The selected journal cards should persist independently.');
    assert.equal(await page.locator('#ux-custom-journal-dailySummary').isChecked(), false,
      'The fixed-position journal summary preference should persist independently.');
    assert.equal(await page.locator('#ux-custom-charts-calories').isChecked(), false,
      'The selected charts should persist independently.');
    assert.equal(await page.locator('#ux-custom-indicators-avgCalories').isChecked(), false,
      'The selected indicators should persist independently.');
    const orderedKeys = async (group) => page.locator(`[data-order-group="${group}"] [data-order-option]`).evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-order-option')));
    assert.deepEqual(await orderedKeys('ux-custom-journal'), ['quickAdd', 'guidance', 'dayOverview'],
      'The journal card order should persist after reload.');
    assert.deepEqual(await orderedKeys('ux-custom-cards'), ['goalSummary', 'frequentItems'],
      'The trend card order should persist after reload.');
    assert.deepEqual(await orderedKeys('ux-custom-charts'), ['hydration', 'calories'],
      'The chart order should persist after reload.');
    assert.deepEqual(await orderedKeys('ux-custom-indicators'), ['avgHydration', 'avgCalories', 'trackedDays', 'recordedEntries'],
      'The indicator order should persist after reload.');
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Journal' }).click();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('heading', { name: 'Ajout rapide' }).count(), 0,
      'The hidden quick-add card should not be rendered in the journal.');
    await page.getByRole('heading', { name: 'Votre journée' }).waitFor({ state: 'visible' });
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Tendances' }).click();
    await page.getByRole('heading', { name: 'Votre évolution' }).waitFor({ state: 'visible' });
    assert.equal(await page.getByRole('heading', { name: 'Apports caloriques par jour' }).count(), 0,
      'The calorie chart should be hidden without hiding the hydration chart.');
    await page.getByRole('heading', { name: 'Hydratation quotidienne' }).waitFor({ state: 'visible' });
    assert.equal(await page.getByText('Moyenne calorique', { exact: true }).count(), 0,
      'The calorie indicator should be hidden independently.');
    await page.getByText('Hydratation moyenne', { exact: true }).waitFor({ state: 'visible' });
    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    await page.locator('#ux-profile-custom').check();
    await page.locator('#ux-custom-journal-quickAdd').check();
    await page.locator('#ux-custom-charts-calories').check();
    await page.locator('#ux-custom-indicators-avgCalories').check();

    await nav.getByRole('button', { name: 'Journal' }).click();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });
    await page.getByRole('heading', { name: 'Ajout rapide' }).waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const source = document.querySelector('[data-custom-order="journal-quickAdd"]');
      const target = document.querySelector('[data-custom-order="journal-dayOverview"]');
      if (!source || !target) throw new Error('Journal cards missing for drag-and-drop test.');
      const transfer = new DataTransfer();
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      source.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: transfer }));
    });
    await page.waitForFunction(() => {
      const cards = Array.from(document.querySelectorAll('aside [data-custom-order^="journal-"]'));
      return cards.sort((a, b) => Number(a.style.order) - Number(b.style.order))
        .map((item) => item.getAttribute('data-custom-order'))
        .join(',') === 'journal-guidance,journal-dayOverview,journal-quickAdd';
    });
    const journalOrder = await page.locator('aside [data-custom-order^="journal-"]').evaluateAll((items) =>
      items.sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((item) => item.getAttribute('data-custom-order')));
    assert.deepEqual(journalOrder, ['journal-guidance', 'journal-dayOverview', 'journal-quickAdd'],
      'The custom journal order should be applied to visible cards.');

    await nav.getByRole('button', { name: 'Tendances' }).click();
    await page.getByRole('heading', { name: 'Apports caloriques par jour' }).waitFor({ state: 'visible' });
    await page.getByText('Moyenne calorique', { exact: true }).waitFor({ state: 'visible' });
    await page.locator('[data-custom-order="trend-chart-hydration"]').dragTo(page.locator('[data-custom-order="trend-chart-calories"]'));
    const chartOrder = await page.locator('[data-testid="trend-content-layout"] [data-custom-order^="trend-chart-"]').evaluateAll((items) =>
      items.sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((item) => item.getAttribute('data-custom-order')));
    assert.deepEqual(chartOrder, ['trend-chart-calories', 'trend-chart-hydration'],
      'The custom chart order should be applied to the trends view.');
    const trendCardsOrder = await page.locator('[data-testid="trend-content-layout"] [data-custom-order^="trend-card-"]').evaluateAll((items) =>
      items.sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((item) => item.getAttribute('data-custom-order')));
    assert.deepEqual(trendCardsOrder, ['trend-card-goalSummary', 'trend-card-frequentItems'],
      'The custom trend card order should be applied to the trends view.');
    const indicatorOrder = await page.locator('[data-custom-order^="indicator-"]').evaluateAll((items) =>
      items.sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((item) => item.getAttribute('data-custom-order')));
    assert.deepEqual(indicatorOrder, ['indicator-avgHydration', 'indicator-avgCalories', 'indicator-trackedDays', 'indicator-recordedEntries'],
      'The custom indicator order should be applied to the trends view.');
    await nav.getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    await page.locator('#ux-profile-guided').check();
    await page.locator('#ux-profile-custom').check();
    assert.equal(await page.locator('#ux-custom-journal-dailySummary').isChecked(), false,
      'Custom selections should remain saved after switching to another profile and back.');
    await page.locator('#ux-profile-guided').check();

    const calorieGoalInput = page.locator('#goal-calories');
    const originalCalorieGoal = await calorieGoalInput.inputValue();
    const saveGoalsButton = page.getByRole('button', { name: 'Objectifs à jour' });
    assert.equal(await saveGoalsButton.isDisabled(), true, 'The goals button should be disabled when values are unchanged.');
    await calorieGoalInput.fill(String(Number(originalCalorieGoal) + 1));
    const changedGoalsButton = page.getByRole('button', { name: 'Enregistrer les modifications' });
    await changedGoalsButton.waitFor({ state: 'visible' });
    assert.equal(await changedGoalsButton.isEnabled(), true, 'The goals button should enable after a valid change.');
    await calorieGoalInput.fill(originalCalorieGoal);
    assert.equal(await page.getByRole('button', { name: 'Objectifs à jour' }).isDisabled(), true, 'Restoring saved values should disable the goals button again.');

    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Télécharger l’historique CSV' }).click(),
    ]);
    assert.equal(csvDownload.suggestedFilename(), 'carnetcal-historique.csv');
    await page.getByRole('status').filter({ hasText: /prises exportées/ }).waitFor({ state: 'visible' });

    await nav.getByRole('button', { name: 'Journal' }).click();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });

    const addTrigger = page.getByRole('button', { name: 'Nouvelle prise' });
    await addTrigger.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible' });
    assert.equal(await dialog.getAttribute('aria-modal'), 'true');
    assert.equal(await dialog.getAttribute('aria-labelledby'), 'entry-composer-title-modal');
    await page.waitForFunction(
      () => document.activeElement?.id === 'entry-name-modal',
      null,
      { timeout: 5000 },
    );
    assert.equal(await page.locator('#entry-name-modal').evaluate((input) => document.activeElement === input), true,
      'The first field should receive focus when the dialog opens.');

    const focusBoundary = await dialog.evaluate((element) => {
      const selector = [
        'a[href]',
        'button:not([disabled])',
        'input:not([disabled]):not([type="hidden"])',
        'select:not([disabled])',
        'textarea:not([disabled])',
        'summary',
        '[tabindex]:not([tabindex="-1"])',
      ].join(',');
      const focusable = Array.from(element.querySelectorAll(selector))
        .filter((candidate) => {
          const insideClosedDetails = candidate.closest('details:not([open])')
            && candidate.tagName !== 'SUMMARY';
          const style = window.getComputedStyle(candidate);
          return !insideClosedDetails
            && style.display !== 'none'
            && style.visibility !== 'hidden'
            && !candidate.closest('[hidden], [aria-hidden="true"]')
            && candidate.getClientRects().length > 0;
        });
      const last = focusable[focusable.length - 1];
      last?.focus();
      return {
        count: focusable.length,
        focusedLast: Boolean(last && document.activeElement === last),
        activeTag: document.activeElement?.tagName ?? 'none',
      };
    });
    assert.ok(focusBoundary.count > 0 && focusBoundary.focusedLast,
      `The last focusable dialog control should receive focus (${JSON.stringify(focusBoundary)}).`);
    await page.keyboard.press('Tab');
    assert.equal(
      await dialog.evaluate((element) => element.contains(document.activeElement)),
      true,
      'Tab navigation must remain inside the dialog.',
    );

    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.match(
      await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ''),
      /Nouvelle prise/,
      'Focus should return to the button that opened the dialog.',
    );

    await nav.getByRole('button', { name: 'Catalogue' }).click();
    await page.getByRole('heading', { name: 'Votre bibliothèque alimentaire' }).waitFor({ state: 'visible' });
    const firstAddButton = page.getByRole('button', { name: 'Ajouter au journal' }).first();
    await firstAddButton.click();
    const quickAddDialog = page.getByRole('dialog');
    await quickAddDialog.waitFor({ state: 'visible' });
    const selectedName = await quickAddDialog.locator('#entry-name-modal').inputValue();
    assert.ok(selectedName.length > 0, 'Choosing a catalogue item should prefill the entry name.');
    await quickAddDialog.locator('#entry-qty-modal').fill('2');
    await quickAddDialog.locator('details').filter({ hasText: 'Ajuster les détails' }).locator('summary').click();
    await quickAddDialog.getByRole('button', { name: 'Saisie manuelle' }).click();
    await quickAddDialog.locator('#entry-manual-weight-modal').fill('7777');
    await quickAddDialog.locator('details').filter({ hasText: 'Date et moment du repas' }).locator('summary').click();
    await quickAddDialog.locator('#entry-moment-modal').selectOption('lunch');

    const formValidity = await quickAddDialog.locator('form').evaluate((form) => ({
      valid: form.checkValidity(),
      invalidFields: Array.from(form.querySelectorAll('input, select, textarea'))
        .filter((field) => !field.validity.valid)
        .map((field) => ({
          id: field.id,
          value: field.value,
          validationMessage: field.validationMessage,
        })),
    }));
    assert.equal(formValidity.valid, true,
      `A prefilled catalogue entry should pass native browser validation: ${JSON.stringify(formValidity)}`);

    const saveButton = quickAddDialog.getByRole('button', { name: 'Ajouter à mon journal' });
    await saveButton.waitFor({ state: 'visible' });
    await saveButton.click();
    try {
      await quickAddDialog.waitFor({ state: 'hidden', timeout: 8000 });
    } catch {
      const diagnostics = await quickAddDialog.evaluate((element) => {
        const value = (selector) => element.querySelector(selector)?.value ?? null;
        return {
          alert: element.querySelector('[role="alert"]')?.textContent?.trim() ?? null,
          name: value('#entry-name-modal'),
          quantity: value('#entry-qty-modal'),
          unit: value('#entry-unit-modal'),
          unitWeight: value('#entry-unit-weight-modal'),
          caloriesPer100: value('#entry-kcal100-modal'),
          date: value('#entry-date-modal'),
          time: value('#entry-time-modal'),
          submitDisabled: element.querySelector('button[type="submit"]')?.disabled ?? null,
        };
      });
      throw new Error(`The catalogue entry was not saved: ${JSON.stringify(diagnostics)}`);
    }
    await page.locator('[data-testid="journal-entry-row"]').filter({ hasText: selectedName }).first().waitFor({ state: 'visible' });
    await nav.getByRole('button', { name: 'Journal' }).click();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });
    const quickSuggestions = page.locator('[data-testid="quick-add-suggestion"]');
    await page.getByRole('button', { name: 'Déjeuner', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Déjeuner', exact: true }).getAttribute('aria-pressed'), 'true');
    const selectedJournalDate = await page.getByLabel('Choisir une autre date').inputValue();
    const selectedWeekday = await page.evaluate((dateKey) => {
      const [year, month, day] = dateKey.split('-').map(Number);
      return new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(new Date(year, month - 1, day));
    }, selectedJournalDate);
    await page.getByTestId('quick-add-context').getByText(new RegExp(`Habitudes de déjeuner pour le ${selectedWeekday}`)).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Récents', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Récents', exact: true }).getAttribute('aria-pressed'), 'true');
    const recentSuggestion = quickSuggestions.filter({ hasText: selectedName }).first();
    await recentSuggestion.waitFor({ state: 'visible' });
    await recentSuggestion.click();
    const reusedEntryDialog = page.getByRole('dialog');
    await reusedEntryDialog.waitFor({ state: 'visible' });
    assert.equal(await reusedEntryDialog.locator('#entry-qty-modal').inputValue(), '2',
      'Quick-add should reuse the quantity from the most recent matching entry.');
    await reusedEntryDialog.locator('details').filter({ hasText: 'Date et moment du repas' }).locator('summary').click();
    assert.equal(await reusedEntryDialog.locator('#entry-moment-modal').inputValue(), 'lunch',
      'Quick-add should preserve the selected meal moment.');
    await reusedEntryDialog.locator('details').filter({ hasText: 'Ajuster les détails' }).locator('summary').click();
    assert.equal(await reusedEntryDialog.locator('#entry-manual-weight-modal').inputValue(), '7777',
      'Quick-add should reuse the exact manually entered total weight.');
    assert.equal(await reusedEntryDialog.getByRole('button', { name: 'Saisie manuelle' }).getAttribute('aria-pressed'), 'true',
      'Quick-add should restore the manual weight mode.');
    await page.keyboard.press('Escape');
    await reusedEntryDialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Fréquents', exact: true }).click();
    await quickSuggestions.filter({ hasText: selectedName }).first().waitFor({ state: 'visible' });
    assert.ok(await quickSuggestions.count() > 0, 'Personalized quick-add suggestions should be available.');

    const relevantVote = page.getByRole('button', { name: `Suggestion ${selectedName} pertinente` });
    const irrelevantVote = page.getByRole('button', { name: `Suggestion ${selectedName} non pertinente` });
    await relevantVote.click();
    await page.waitForFunction((label) => Array.from(document.querySelectorAll('button[aria-label]')).some(
      (button) => button.getAttribute('aria-label') === label && button.getAttribute('aria-pressed') === 'true'
    ), `Suggestion ${selectedName} pertinente`);
    await irrelevantVote.click();
    await page.waitForFunction((label) => Array.from(document.querySelectorAll('button[aria-label]')).some(
      (button) => button.getAttribute('aria-label') === label && button.getAttribute('aria-pressed') === 'true'
    ), `Suggestion ${selectedName} non pertinente`);
    await relevantVote.click();
    await page.waitForFunction((label) => Array.from(document.querySelectorAll('button[aria-label]')).some(
      (button) => button.getAttribute('aria-label') === label && button.getAttribute('aria-pressed') === 'true'
    ), `Suggestion ${selectedName} pertinente`);
    await page.reload();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Déjeuner', exact: true }).click();
    const restoredVote = page.getByRole('button', { name: `Suggestion ${selectedName} pertinente` });
    await restoredVote.waitFor({ state: 'visible' });
    await page.waitForFunction((label) => Array.from(document.querySelectorAll('button[aria-label]')).some(
      (button) => button.getAttribute('aria-label') === label && button.getAttribute('aria-pressed') === 'true'
    ), `Suggestion ${selectedName} pertinente`);


    const previousDate = new Date(`${selectedJournalDate}T12:00:00`);
    previousDate.setDate(previousDate.getDate() - 1);
    const previousDateKey = [
      previousDate.getFullYear(),
      String(previousDate.getMonth() + 1).padStart(2, '0'),
      String(previousDate.getDate()).padStart(2, '0'),
    ].join('-');
    const journalDateInput = page.getByLabel('Choisir une autre date');
    await journalDateInput.fill(previousDateKey);
    await page.getByTestId('quick-add-context').getByText(/Aucune prise personnelle avant cette date/).waitFor({ state: 'visible' });
    await journalDateInput.fill(selectedJournalDate);
    await page.getByTestId('quick-add-context').getByText(new RegExp(`Habitudes de déjeuner pour le ${selectedWeekday}`)).waitFor({ state: 'visible' });

    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Entrées', exact: true }).click();
    await page.getByRole('heading', { name: 'Tableau de bord des entrées' }).waitFor({ state: 'visible' });
    await page.getByTestId('entries-dashboard').waitFor({ state: 'visible' });
    await page.getByTestId('entries-count-comparison').waitFor({ state: 'visible' });
    await page.getByTestId('entries-calorie-comparison').waitFor({ state: 'visible' });
    await page.getByTestId('entries-meal-lunch').click();
    assert.equal(await page.getByTestId('entries-meal-filter').inputValue(), 'lunch',
      'Clicking a meal distribution should filter the entry history.');
    await page.getByTestId('entries-meal-lunch').click();
    assert.equal(await page.getByTestId('entries-meal-filter').inputValue(), 'all',
      'Clicking the active meal distribution should clear that filter.');
    await page.getByRole('button', { name: `Filtrer sur ${selectedName}` }).click();
    assert.equal(await page.getByTestId('entries-search').inputValue(), selectedName,
      'Clicking a frequent item should apply it to the history search.');
    await page.getByTestId('entries-search').fill(selectedName);
    await page.getByTestId('entries-list-row').filter({ hasText: selectedName }).first().waitFor({ state: 'visible' });
    assert.ok(Number((await page.getByTestId('entries-total').textContent())?.replace(/[^0-9]/g, '') ?? 0) >= 1,
      'The entries dashboard should count the user-created journal entry.');
    await page.getByTestId('entries-search').fill('');
    await page.getByRole('button', { name: 'Exporter CSV' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Tableau de bord des entrées desktop');

    await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('button', { name: 'Journal' }).click();
    await page.getByRole('heading', { name: /Votre équilibre/ }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Journal desktop après ajout');

    assert.deepEqual(pageErrors, [], 'The desktop flow should not trigger uncaught JavaScript errors.');
  } finally {
    await context.close();
  }
}

async function testMobile(browser) {
  const { context, page, pageErrors } = await preparePage(browser, { width: 360, height: 800 });
  try {
    const mobileNav = page.getByRole('navigation', { name: 'Navigation mobile' });
    await mobileNav.waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Journal mobile');
    await assertAccessibleControls(page, 'Journal mobile');
    await page.getByTestId('personal-meal-routine-manager').getByRole('heading', { name: 'Mes routines personnelles' }).waitFor({ state: 'visible' });

    await mobileNav.getByRole('button', { name: 'Catalogue' }).click();
    await page.getByRole('heading', { name: 'Votre bibliothèque alimentaire' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Catalogue mobile');
    await assertAccessibleControls(page, 'Catalogue mobile');

    await mobileNav.getByRole('button', { name: 'Tendances' }).click();
    await page.getByRole('heading', { name: 'Votre évolution' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Tendances mobile');

    await mobileNav.getByRole('button', { name: 'Objectifs' }).click();
    await page.getByRole('heading', { name: 'Objectifs & compte' }).waitFor({ state: 'visible' });
    await assertNoHorizontalOverflow(page, 'Objectifs mobile');
    await page.locator('#ux-profile-custom').check();
    await assertNoHorizontalOverflow(page, 'Profil personnalisé mobile');
    await assertAccessibleControls(page, 'Profil personnalisé mobile');
    await page.locator('#ux-profile-guided').check();

    const addTrigger = mobileNav.getByRole('button', { name: 'Ajouter une prise' });
    await addTrigger.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: 'Fermer le formulaire' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(
      await addTrigger.evaluate((element) => element === document.activeElement),
      true,
      'Closing the mobile dialog should restore focus to the add button.',
    );

    await assertNoHorizontalOverflow(page, 'Objectifs mobile après fermeture du formulaire');
    assert.deepEqual(pageErrors, [], 'The mobile flow should not trigger uncaught JavaScript errors.');
  } finally {
    await context.close();
  }
}

async function testResponsiveBreakpoints(browser) {
  const breakpoints = [
    { width: 768, navigation: 'mobile' },
    { width: 1024, navigation: 'desktop' },
  ];

  for (const breakpoint of breakpoints) {
    const { context, page, pageErrors } = await preparePage(browser, {
      width: breakpoint.width,
      height: 900,
    });

    try {
      if (breakpoint.navigation === 'mobile') {
        const mobileNav = page.getByRole('navigation', { name: 'Navigation mobile' });
        await mobileNav.waitFor({ state: 'visible' });
        await page.getByRole('navigation', { name: 'Navigation principale' }).waitFor({ state: 'hidden' });
        await mobileNav.getByRole('button', { name: 'Tendances' }).click();
      } else {
        const desktopNav = page.getByRole('navigation', { name: 'Navigation principale' });
        await desktopNav.waitFor({ state: 'visible' });
        await page.getByRole('navigation', { name: 'Navigation mobile' }).waitFor({ state: 'hidden' });
        await desktopNav.getByRole('button', { name: 'Tendances' }).click();
      }

      await page.getByRole('heading', { name: 'Votre évolution' }).waitFor({ state: 'visible' });
      await assertNoHorizontalOverflow(page, `Navigation ${breakpoint.navigation} à ${breakpoint.width}px`);
      await assertAccessibleControls(page, `Navigation ${breakpoint.navigation} à ${breakpoint.width}px`);
      assert.deepEqual(
        pageErrors,
        [],
        `The ${breakpoint.width}px breakpoint should not trigger uncaught JavaScript errors.`,
      );
      console.log(`✓ Navigation responsive à ${breakpoint.width}px : ${breakpoint.navigation}.`);
    } finally {
      await context.close();
    }
  }
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  await testDesktop(browser);
  console.log('✓ Parcours desktop : navigation, formulaires, ajout au journal et focus clavier.');
  await testResponsiveBreakpoints(browser);
  await testMobile(browser);
  console.log('✓ Parcours mobile : navigation complète, fenêtre de saisie et absence de débordement horizontal.');
  console.log('✓ Aucun bouton ou champ de formulaire sans nom accessible.');
} finally {
  if (browser) await browser.close();
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      delay(3000),
    ]);
  }
}
