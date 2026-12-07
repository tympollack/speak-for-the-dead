import assert from 'node:assert/strict';
import test from 'node:test';
import { GET } from '../app/api/health/route.ts';

test('GET /api/health returns canonical build SHA and @digitalcanopy/* telemetry (STORY-SFTD-07)', async () => {
  const prevSha = process.env.VERCEL_GIT_COMMIT_SHA;
  const prevRef = process.env.VERCEL_GIT_COMMIT_REF;
  const prevEnv = process.env.VERCEL_ENV;
  const prevSupa = process.env.SUPABASE_URL;
  const prevPubSupa = process.env.NEXT_PUBLIC_SUPABASE_URL;

  process.env.VERCEL_GIT_COMMIT_SHA = 'aabbccddeeff0011';
  process.env.VERCEL_GIT_COMMIT_REF = 'staging';
  process.env.VERCEL_ENV = 'preview';
  delete process.env.SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;

  try {
    const req = new Request('https://sftd-stag.sunshade.icu/api/health', {
      headers: { host: 'sftd-stag.sunshade.icu' },
    });
    const res = await GET(req);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store, no-cache, must-revalidate');
    assert.equal(body.status, 'healthy');
    assert.equal(body.appId, 'speak-for-the-dead');
    assert.equal(body.displayName, 'Speak for the Dead');
    assert.equal(body.build?.commitSha, 'aabbccddeeff0011');
    assert.equal(body.build?.shortSha, 'aabbccd');
    assert.equal(body.build?.branch, 'staging');
    assert.equal(body.build?.environment, 'staging');
    assert.ok(body.dependencies?.digitalCanopy?.['@digitalcanopy/health']);
  } finally {
    if (prevSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA;
    else process.env.VERCEL_GIT_COMMIT_SHA = prevSha;
    if (prevRef === undefined) delete process.env.VERCEL_GIT_COMMIT_REF;
    else process.env.VERCEL_GIT_COMMIT_REF = prevRef;
    if (prevEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevEnv;
    if (prevSupa !== undefined) process.env.SUPABASE_URL = prevSupa;
    if (prevPubSupa !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = prevPubSupa;
  }
});
