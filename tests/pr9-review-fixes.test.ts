import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findHostAuthCookiesToExpire,
  getSupabaseAuthCookiePrefix,
  isLegacyAuthCookieName,
  isSunShadeHost,
} from '../lib/supabase/client.ts';
import {
  escapePostgresLikeLiteral,
  matchesLiteralSubstring,
} from '../lib/recordsSearch.ts';

test('getSupabaseAuthCookiePrefix extracts project ref prefix', () => {
  assert.equal(
    getSupabaseAuthCookiePrefix('https://rweehbzsflhhtwjrjnvy.supabase.co'),
    'sb-rweehbzsflhhtwjrjnvy-auth-token',
  );
  assert.equal(getSupabaseAuthCookiePrefix('not-a-url'), null);
});

test('isSunShadeHost matches apex and subdomains only', () => {
  assert.equal(isSunShadeHost('speak.sunshade.icu'), true);
  assert.equal(isSunShadeHost('sunshade.icu'), true);
  assert.equal(isSunShadeHost('evilsunshade.icu'), false);
  assert.equal(isSunShadeHost('localhost'), false);
});

test('findHostAuthCookiesToExpire expires duplicate host-only cookies and preserves single ones unless forced', () => {
  const prefix = 'sb-rweehbzsflhhtwjrjnvy-auth-token';
  const duplicateHeader = [
    `${prefix}.0=revoked_host_chunk0`,
    `${prefix}.1=revoked_host_chunk1`,
    `${prefix}.0=fresh_hub_chunk0`,
    `${prefix}.1=fresh_hub_chunk1`,
    'other_cookie=value',
  ].join('; ');

  assert.deepEqual(
    findHostAuthCookiesToExpire(duplicateHeader, prefix, false),
    [`${prefix}.0`, `${prefix}.1`],
  );

  const singleHostHeader = `${prefix}=stale_host_session; other_cookie=1`;
  assert.deepEqual(findHostAuthCookiesToExpire(singleHostHeader, prefix, false), []);
  assert.deepEqual(findHostAuthCookiesToExpire(singleHostHeader, prefix, true), [prefix]);
  assert.equal(isLegacyAuthCookieName(`${prefix}-code-verifier.0`, prefix), true);
});

test('escapePostgresLikeLiteral escapes %, _, and backslash', () => {
  assert.equal(escapePostgresLikeLiteral('100%'), '100\\%');
  assert.equal(escapePostgresLikeLiteral('a_b'), 'a\\_b');
  assert.equal(escapePostgresLikeLiteral('a\\b%c_d'), 'a\\\\b\\%c\\_d');
});

test('matchesLiteralSubstring treats %, _, *, and backslash literally', () => {
  assert.equal(matchesLiteralSubstring('100% of samples failed', '100%'), true);
  assert.equal(matchesLiteralSubstring('100 workers affected', '100%'), false);

  assert.equal(matchesLiteralSubstring('Part A_1 recalled', 'a_1'), true);
  assert.equal(matchesLiteralSubstring('Part AX1 recalled', 'a_1'), false);

  assert.equal(matchesLiteralSubstring('Model X*200 recall', 'x*200'), true);
  assert.equal(matchesLiteralSubstring('Model XY200 recall', 'x*200'), false);

  assert.equal(matchesLiteralSubstring('Path C:\\logs\\osha', 'c:\\logs'), true);
  assert.equal(matchesLiteralSubstring('Path C:/logs/osha', 'c:\\logs'), false);
});
