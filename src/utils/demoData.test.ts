import test from 'node:test';
import assert from 'node:assert/strict';
import { removeDemoEntries } from './demoData';

test('removes only deterministic demo rows and preserves personal journal entries', () => {
  const personal = { id: 'entry_123', name: 'Pomme' };
  const demo = { id: 'seed_1', name: 'Café noir' };
  const secondDemo = { id: 'seed_2', name: 'Pain complet' };

  const result = removeDemoEntries([demo, personal, secondDemo]);

  assert.deepEqual(result.remaining, [personal]);
  assert.equal(result.removedCount, 2);
  assert.equal(personal.name, 'Pomme');
});

test('keeps every record unchanged when no demo data exists', () => {
  const entries = [{ id: 'entry_1' }, { id: 'entry_2' }];

  const result = removeDemoEntries(entries);

  assert.deepEqual(result.remaining, entries);
  assert.equal(result.removedCount, 0);
});

test('handles empty and malformed records safely', () => {
  const result = removeDemoEntries([
    { id: 'seed_1' },
    { id: '' },
    {},
  ]);

  assert.deepEqual(result.remaining, [{ id: '' }, {}]);
  assert.equal(result.removedCount, 1);
});
