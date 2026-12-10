import type { CookieOptions, Response } from 'express';

export const CSRF_COOKIE = 'vb_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** The access cookie reaches every API route; the refresh cookie only the auth routes. */
const ACCESS_PATH = '/api';
const REFRESH_PATH = '/api/v1/auth';

export interface CookieNames {
  access: string;
  refresh: string;
}

export function cookieNames(secure: boolean): CookieNames {
  const prefix = secure ? '__Secure-' : '';
  return { access: `${prefix}vb_at`, refresh: `${prefix}vb_rt` };
}

export interface IssuedSession {
  accessToken: string;
  accessMaxAgeMs: number;
  refreshToken: string;
  refreshMaxAgeMs: number;
  csrfToken: string;
}

export function setSessionCookies(res: Response, secure: boolean, s: IssuedSession): void {
  const names = cookieNames(secure);
  const base: CookieOptions = { secure, sameSite: 'strict' };
  res.cookie(names.access, s.accessToken, {
    ...base,
    httpOnly: true,
    path: ACCESS_PATH,
    maxAge: s.accessMaxAgeMs,
  });
  res.cookie(names.refresh, s.refreshToken, {
    ...base,
    httpOnly: true,
    path: REFRESH_PATH,
    maxAge: s.refreshMaxAgeMs,
  });
  // Readable by the web app, which echoes it in the X-CSRF-Token header (double submit).
  res.cookie(CSRF_COOKIE, s.csrfToken, {
    ...base,
    httpOnly: false,
    path: '/',
    maxAge: s.refreshMaxAgeMs,
  });
}

export function clearSessionCookies(res: Response, secure: boolean): void {
  const names = cookieNames(secure);
  const base: CookieOptions = { secure, sameSite: 'strict' };
  res.clearCookie(names.access, { ...base, httpOnly: true, path: ACCESS_PATH });
  res.clearCookie(names.refresh, { ...base, httpOnly: true, path: REFRESH_PATH });
  res.clearCookie(CSRF_COOKIE, { ...base, path: '/' });
}

export function readCookie(cookies: unknown, name: string): string | undefined {
  if (!cookies || typeof cookies !== 'object') return undefined;
  const value = (cookies as Record<string, unknown>)[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
