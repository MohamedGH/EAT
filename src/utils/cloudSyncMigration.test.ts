import test from 'node:test';
import assert from 'node:assert/strict';
import { getMissingCloudRecords, toCloudDocumentId } from './cloudSyncMigration';

test('cloud migration keeps valid ids stable and normalizes unsafe ids deterministically', () => {
  assert.equal(toCloudDocumentId('entry_123'), 'entry_123');
  assert.equal(toCloudDocumentId('local_abc'), 'local_abc');
  assert.equal(toCloudDocumentId('entry with spaces'), toCloudDocumentId('entry with spaces'));
  assert.match(toCloudDocumentId('entry with spaces'), /^[a-zA-Z0-9_-]{1,128}$/);
});

test('cloud migration excludes demo seeds and records already present in cloud', () => {
  const records = [
    { id: 'seed_demo', name: 'Demo' },
    { id: 'entry_cloud', name: 'Already synced' },
    { id: 'entry_local', name: 'Local' },
  ];
  const missing = getMissingCloudRecords(records, new Set(['entry_cloud']));
  assert.deepEqual(missing.map(({ id }) => id), ['entry_local']);
});

test('cloud migration collapses duplicate local ids and never changes the original record', () => {
  const first = { id: 'entry_duplicate', name: 'First copy' };
  const second = { id: 'entry_duplicate', name: 'Second copy' };
  const missing = getMissingCloudRecords([first, second], new Set());
  assert.equal(missing.length, 1);
  assert.equal(missing[0].record, first);
  assert.equal(first.name, 'First copy');
});
