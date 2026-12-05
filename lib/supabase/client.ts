/**
 * client.ts
 *
 * Browser-side Supabase client factory backed by @digitalcanopy/supabase.
 *
 * Inherits shared .sunshade.icu cross-subdomain SSO cookie handling from
 * @digitalcanopy/supabase while scoping PostgREST table/RPC calls to the
 * `speak_for_the_dead` schema.
 *
 * Loaded lazily inside `createClient()` so static/SSR build phases without
 * runtime NEXT_PUBLIC_SUPABASE_* environment variables do not fail module evaluation.
 */

type SharedSupabaseModule = typeof import('@digitalcanopy/supabase');
type SharedSupabaseClient = SharedSupabaseModule['supabase'];
type ScopedPostgrestClient = ReturnType<SharedSupabaseClient['schema']>;

export interface SftdBrowserClient {
  auth: SharedSupabaseClient['auth'];
  storage: SharedSupabaseClient['storage'];
  functions: SharedSupabaseClient['functions'];
  schema: SharedSupabaseClient['schema'];
  from: ScopedPostgrestClient['from'];
  rpc: ScopedPostgrestClient['rpc'];
}

let cachedClient: SftdBrowserClient | null = null;

export function isSunShadeHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'sunshade.icu' || host.endsWith('.sunshade.icu');
}

export function getSupabaseAuthCookiePrefix(
  supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (!supabaseUrl) return null;
  try {
    const parsed = new URL(supabaseUrl);
    const projectRef = parsed.hostname.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : null;
  } catch {
    return null;
  }
}

export function isLegacyAuthCookieName(name: string, cookiePrefix: string | null): boolean {
  if (cookiePrefix) {
    return (
      name === cookiePrefix ||
      name.startsWith(`${cookiePrefix}.`) ||
      name === `${cookiePrefix}-code-verifier` ||
      name.startsWith(`${cookiePrefix}-code-verifier.`)
    );
  }
  return /^sb-[a-z0-9]+-auth-token(?:\.\d+|-code-verifier(?:\.\d+)?)?$/i.test(name);
}

/**
 * Finds legacy host-only Supabase auth cookies that should be expired on
 * SunShade domains so they cannot shadow `.sunshade.icu` SSO cookies.
 *
 * When `forceClearHostOnly` is false, only cookie names that appear multiple
 * times (both host-only and `.sunshade.icu` scopes present) are expired.
 * When `forceClearHostOnly` is true (e.g. during Hub callback), every matching
 * auth cookie name is expired at host scope while preserving `.sunshade.icu`.
 */
export function findHostAuthCookiesToExpire(
  rawCookieHeader: string,
  cookiePrefix: string | null,
  forceClearHostOnly = false,
): string[] {
  if (!rawCookieHeader) return [];
  const counts = new Map<string, number>();

  for (const chunk of rawCookieHeader.split(';')) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf('=');
    const name = eqIdx === -1 ? trimmed : trimmed.slice(0, eqIdx).trim();
    if (!isLegacyAuthCookieName(name, cookiePrefix)) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const toExpire: string[] = [];
  for (const [name, count] of counts.entries()) {
    if (forceClearHostOnly || count > 1) {
      toExpire.push(name);
    }
  }
  return toExpire;
}

/**
 * Expires legacy host-only Supabase auth cookies on `.sunshade.icu` hosts
 * without setting `Domain=...`, leaving the shared `.sunshade.icu` copy intact.
 */
export function reconcileLegacyHostAuthCookies(options?: {
  forceClearHostOnly?: boolean;
}): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!isSunShadeHost(window.location.hostname)) return;

  const prefix = getSupabaseAuthCookiePrefix();
  const names = findHostAuthCookiesToExpire(
    document.cookie,
    prefix,
    Boolean(options?.forceClearHostOnly),
  );
  if (names.length === 0) return;

  const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
  for (const name of names) {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${secureAttr}`;
  }
}

/**
 * Returns the browser Supabase client configured via @digitalcanopy/supabase
 * and scoped to the `speak_for_the_dead` database schema.
 */
export async function createClient(): Promise<SftdBrowserClient> {
  reconcileLegacyHostAuthCookies({ forceClearHostOnly: false });

  if (cachedClient) return cachedClient;

  const { supabase } = await import('@digitalcanopy/supabase');
  const scoped = supabase.schema('speak_for_the_dead');

  cachedClient = {
    auth: supabase.auth,
    storage: supabase.storage,
    functions: supabase.functions,
    schema: supabase.schema.bind(supabase),
    from: scoped.from.bind(scoped),
    rpc: scoped.rpc.bind(scoped),
  };

  return cachedClient;
}
