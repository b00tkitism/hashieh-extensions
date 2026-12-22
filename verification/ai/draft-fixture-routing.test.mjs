import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAFT_FIXTURE_URL, draftFixtureRequestKind } from './draft-fixture-routing.mjs';

test('only the exact fixture document is fulfilled', () => {
  assert.equal(draftFixtureRequestKind(DRAFT_FIXTURE_URL, 'document'), 'document');
  assert.equal(draftFixtureRequestKind(`${DRAFT_FIXTURE_URL}other`, 'document'), 'blocked');
  assert.equal(draftFixtureRequestKind(DRAFT_FIXTURE_URL, 'script'), 'blocked');
});

test('owned local blob images remain loadable without allowing network images', () => {
  assert.equal(draftFixtureRequestKind(`blob:${DRAFT_FIXTURE_URL}image`, 'image'), 'local-image');
  for (const url of [
    `${DRAFT_FIXTURE_URL}image.png`,
    'https://other.invalid/image.png',
    'blob:https://other.invalid/image',
    'blob:http://draft-owner-fixture.invalid/image',
    'blob:https://draft-owner-fixture.invalid.other.invalid/image',
  ]) assert.equal(draftFixtureRequestKind(url, 'image'), 'blocked');
});

test('local blob permission cannot load scripts, workers or documents', () => {
  for (const type of ['script', 'worker', 'document', 'fetch', 'xhr']) {
    assert.equal(draftFixtureRequestKind(`blob:${DRAFT_FIXTURE_URL}content`, type), 'blocked');
  }
});
