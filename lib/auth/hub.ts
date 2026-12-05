export const AUTH_STATE_COOKIE = 'sftd_auth_state';
export const AUTH_STATE_MAX_AGE_SECONDS = 600;

export function getHubUrl(): string {
  const rawHubUrl = process.env.NEXT_PUBLIC_SUNSHADE_HUB_URL || 'https://hub.sunshade.icu';
  return rawHubUrl.replace(/\/+$/, '');
}

export function getSafeNextPath(rawNext: string | null | undefined, origin: string): string {
  if (!rawNext || !rawNext.startsWith('/')) return '/';

  try {
    const url = new URL(rawNext, origin);
    if (url.origin !== origin || url.pathname.startsWith('//')) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

export function loginPath(next: string): string {
  return `/auth/login?next=${encodeURIComponent(next)}`;
}

/**
 * Hub either returns to our exact `redirectTo` (query intact) or rewrites
 * trusted non-sunshade.icu targets to `/auth/callback#...&next=<path+search>`,
 * so `state`/`next` may arrive nested inside the fragment's `next`.
 */
export function getCallbackReturnParams(
  search: string,
  fragment: URLSearchParams,
  origin: string,
  callbackPath: string,
): URLSearchParams {
  const query = new URLSearchParams(search);
  if (query.has('state')) return query;

  const fragmentNext = fragment.get('next');
  if (fragmentNext) {
    try {
      const nested = new URL(fragmentNext, origin);
      if (nested.origin === origin && nested.pathname === callbackPath) {
        return nested.searchParams;
      }
    } catch {
      // Fall through to the plain query.
    }
  }

  return query;
}
