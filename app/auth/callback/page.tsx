'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

function getSafeNextPath(rawNext: string | null): string {
  if (
    rawNext &&
    rawNext.startsWith('/') &&
    !rawNext.startsWith('//') &&
    !rawNext.includes('\\')
  ) {
    return rawNext;
  }

  return '/';
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState('Completing sign-in…');

  useEffect(() => {
    let cancelled = false;

    const completeSignIn = async () => {
      const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const nextPath = getSafeNextPath(params.get('next'));

      if (!accessToken || !refreshToken) {
        setMessage('Sign-in could not be completed. Please return home and try again.');
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken,
      });

      if (cancelled) return;

      if (error) {
        setMessage('Sign-in could not be completed. Please return home and try again.');
        return;
      }

      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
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
