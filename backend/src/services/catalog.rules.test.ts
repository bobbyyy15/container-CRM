import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOG, isCatalogKind, cleanCatalogName, describeUsage } from './catalog.rules';

test('only the three catalog lists are addressable by name', () => {
  assert.ok(isCatalogKind('sizes'));
  assert.ok(isCatalogKind('conditions'));
  assert.ok(isCatalogKind('categories'));
  assert.equal(isCatalogKind('inventory'), false);
  assert.equal(isCatalogKind('constructor'), false);
});

test('every list counts inventory by name, since inventory stores the name as text', () => {
  for (const config of Object.values(CATALOG)) {
    assert.ok(config.references.some(r => r.kind === 'name' && r.table === 'inventory'), config.table);
  }
});

test('names are trimmed, inner spaces collapsed, and length-checked', () => {
  assert.equal(cleanCatalogName('  40ft   HC '), '40ft HC');
  assert.equal(cleanCatalogName(''), null);
  assert.equal(cleanCatalogName('   '), null);
  assert.equal(cleanCatalogName(undefined), null);
  assert.equal(cleanCatalogName('x'.repeat(61)), null);
});

test('usage reads naturally and is null when nothing refers to the entry', () => {
  assert.equal(describeUsage([{ label: 'sale', count: 0 }]), null);
  assert.equal(describeUsage([{ label: 'sale', count: 1 }]), 'Used by 1 sale.');
  assert.equal(
    describeUsage([{ label: 'inquiry', count: 2 }, { label: 'sale', count: 0 }, { label: 'inventory record', count: 3 }]),
    'Used by 2 inquiries and 3 inventory records.',
  );
});
