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

/**
 * Returns the browser Supabase client configured via @digitalcanopy/supabase
 * and scoped to the `speak_for_the_dead` database schema.
 */
export async function createClient(): Promise<SftdBrowserClient> {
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
