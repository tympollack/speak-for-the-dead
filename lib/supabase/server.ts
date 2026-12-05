/**
 * server.ts
 *
 * Server-side Supabase client factory using @supabase/ssr.
 *
 * Usage (Server Component, Route Handler, Server Action):
 *   import { createClient } from '@/lib/supabase/server';
 *   const supabase = await createClient();
 *
 * This client uses the public anon key and reads the user's session from
 * HTTP cookies, making it appropriate for any server-side code that runs in
 * the context of an authenticated user request.
 *
 * For privileged server operations (bypassing RLS), use the admin client
 * defined inline in the relevant route handler with the service role key.
 */

import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';

const SSO_DOMAIN = '.sunshade.icu';

/**
 * Returns an async server-side Supabase client that reads/writes the auth
 * session via Next.js cookie store and mirrors @digitalcanopy/supabase SSO
 * cookie domain settings when running on *.sunshade.icu.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const rawHost = headerStore.get('x-forwarded-host') || headerStore.get('host') || '';
  const hostname = rawHost.split(',')[0].trim().toLowerCase().split(':')[0];
  const isSunShadeHost = hostname === 'sunshade.icu' || hostname.endsWith('.sunshade.icu');

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: 'speak_for_the_dead' },
      cookies: {
        /** Return all cookies for Supabase to locate the session token. */
        getAll() {
          return cookieStore.getAll();
        },
        /**
         * Persist refreshed tokens back to the response.  Silently ignored
         * inside Server Components where mutation is not permitted.
         */
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, {
                ...options,
                ...(isSunShadeHost
                  ? {
                      domain: SSO_DOMAIN,
                      path: '/',
                      sameSite: 'lax',
                      secure: true,
                    }
                  : {}),
              }),
            );
          } catch {
            // Intentionally suppressed: Server Components cannot set cookies.
          }
        },
      },
    },
  );
}
