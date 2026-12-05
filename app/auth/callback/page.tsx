'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient, reconcileLegacyHostAuthCookies } from '@/lib/supabase/client';
import { AUTH_STATE_COOKIE, getCallbackReturnParams, getSafeNextPath } from '@/lib/auth/hub';

function readAndClearAuthState(): string | null {
  const prefix = `${AUTH_STATE_COOKIE}=`;
  const cookie = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  document.cookie = `${AUTH_STATE_COOKIE}=; Path=/auth/callback; Max-Age=0; SameSite=Lax`;

  return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : null;
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState('Completing sign-in…');

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const returnParams = getCallbackReturnParams(
        window.location.search,
        params,
        window.location.origin,
        window.location.pathname,
      );
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const nextPath = getSafeNextPath(returnParams.get('next'), window.location.origin);
      const returnedState = returnParams.get('state');
      const expectedState = readAndClearAuthState();

      window.history.replaceState(null, '', window.location.pathname);

      if (!returnedState || !expectedState || returnedState !== expectedState) {
        setMessage('Sign-in could not be verified. Please return home and try again.');
        return;
      }

      // Clear any stale legacy host-only auth cookie before reading the shared Hub session.
      reconcileLegacyHostAuthCookies({ forceClearHostOnly: true });

      const supabase = await createClient();

      if (!accessToken || !refreshToken) {
        // Hub returns *.sunshade.icu targets without tokens; a shared session cookie may already exist.
        const { data: { user } } = await supabase.auth.getUser();
        if (cancelled) return;
        if (user) {
          router.replace(nextPath);
        } else {
          setMessage('Sign-in could not be completed. Please return home and try again.');
        }
        return;
      }

      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (cancelled) return;

      if (error) {
        setMessage('Sign-in could not be completed. Please return home and try again.');
        return;
      }

      router.replace(nextPath);
    };

    void completeSignIn();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(160deg, #0A0A0F 0%, #0F0F17 100%)',
      color: 'rgba(255,255,255,0.75)',
      fontSize: '0.95rem',
      padding: '24px',
      textAlign: 'center',
    }}>
      {message}
    </main>
  );
}
