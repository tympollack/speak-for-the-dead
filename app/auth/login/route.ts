import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  AUTH_STATE_COOKIE,
  AUTH_STATE_MAX_AGE_SECONDS,
  getHubUrl,
  getSafeNextPath,
} from '@/lib/auth/hub';

function getRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const host = forwardedHost || request.headers.get('host') || request.nextUrl.host;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(/:$/, '');
  return `${proto}://${host}`;
}

export function GET(request: NextRequest) {
  const origin = getRequestOrigin(request);
  const next = getSafeNextPath(request.nextUrl.searchParams.get('next'), origin);
  const state = crypto.randomBytes(32).toString('base64url');

  const callbackUrl = new URL('/auth/callback', origin);
  callbackUrl.searchParams.set('next', next);
  callbackUrl.searchParams.set('state', state);

  const response = NextResponse.redirect(
    `${getHubUrl()}/login?redirectTo=${encodeURIComponent(callbackUrl.toString())}`,
  );
  response.cookies.set(AUTH_STATE_COOKIE, state, {
    path: '/auth/callback',
    maxAge: AUTH_STATE_MAX_AGE_SECONDS,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
