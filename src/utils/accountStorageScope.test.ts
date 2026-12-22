import test from 'node:test';
import assert from 'node:assert/strict';
import { getStorageScopeTransition, getUserScopedStorageKey } from './accountStorageScope';

test('first authenticated account claims existing guest data', () => {
  assert.equal(getStorageScopeTransition(null, 'google-user-a'), 'claim-unowned');
  assert.equal(getStorageScopeTransition('', 'google-user-a'), 'claim-unowned');
});

test('same account keeps its local backup without switching scope', () => {
  assert.equal(getStorageScopeTransition('google-user-a', 'google-user-a'), 'same-user');
});

test('a different account must switch to an isolated local storage namespace', () => {
  assert.equal(getStorageScopeTransition('google-user-a', 'google-user-b'), 'switch-user');
  assert.notEqual(
    getUserScopedStorageKey('carnetcal_entries_v1', 'google-user-a'),
    getUserScopedStorageKey('carnetcal_entries_v1', 'google-user-b'),
  );
});
