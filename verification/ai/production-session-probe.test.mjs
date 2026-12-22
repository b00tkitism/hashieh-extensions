import assert from 'node:assert/strict';
import test from 'node:test';

import { sessionCookieHeader } from './production-session-probe.mjs';

const cookie = {
  name: 'qa-session', value: 'synthetic-only', domain: 'notes.hexaops.ir',
  path: '/', expires: -1, secure: true,
};

test('only cookies valid for the fixed session endpoint leave the workstation', () => {
  assert.equal(sessionCookieHeader({ cookies: [
    cookie,
    { ...cookie, name: 'wrong-host', domain: 'unrelated.invalid' },
    { ...cookie, name: 'host-only-parent', domain: 'hexaops.ir' },
    { ...cookie, name: 'expired', expires: 10 },
    { ...cookie, name: 'wrong-path', path: '/graphql' },
    { ...cookie, name: 'partial-path', path: '/api/auth/ses' },
  ] }, 20), 'qa-session=synthetic-only');
});

test('domain and path cookies follow subdomain and path boundaries', () => {
  assert.equal(sessionCookieHeader({ cookies: [
    { ...cookie, name: 'parent', domain: '.hexaops.ir', path: '/api/auth' },
    { ...cookie, name: 'exact', path: '/api/auth/session' },
    { ...cookie, name: 'live', expires: 21 },
    { ...cookie, name: 'suffix', domain: '.xaops.ir' },
  ] }, 20), 'parent=synthetic-only; exact=synthetic-only; live=synthetic-only');
});

test('missing matching credentials fail before dispatch', () => {
  assert.throws(() => sessionCookieHeader({ cookies: [] }));
  assert.throws(() => sessionCookieHeader({ cookies: [{ ...cookie, expires: 20 }] }, 20));
  assert.throws(() => sessionCookieHeader({}));
});

test('cookie names cannot inject request headers', () => {
  for (const name of ['', 'bad name', 'bad\r\nX-Header', 'bad:header', 'bad;cookie']) {
    assert.throws(() => sessionCookieHeader({ cookies: [{ ...cookie, name }] }));
  }
});

test('cookie values cannot inject headers or additional cookies', () => {
  for (const value of ['bad\r\nX-Header: value', 'bad; other=cookie', 'bad\u0000', 'bad,other', 'bad value']) {
    assert.throws(() => sessionCookieHeader({ cookies: [{ ...cookie, value }] }));
  }
});
