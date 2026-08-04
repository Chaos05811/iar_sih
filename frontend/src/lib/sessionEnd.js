import { signOut } from 'firebase/auth';
import { auth } from './firebase';
import { clearCachedSession } from './authSession';
import { disconnectLiveSocket } from './liveTeam';

let ending = false;

function isPublicPath(pathname) {
  return pathname === '/' || pathname === '/signin' || pathname === '/signup';
}

/**
 * Hard logout used when admin deletes the account / session is revoked.
 * Clears local state, signs out of Firebase, disconnects Socket.IO, goes to landing.
 */
export async function forceEndSession(redirectTo = '/') {
  if (ending) return;
  ending = true;
  try {
    disconnectLiveSocket();
    clearCachedSession();
    await signOut(auth).catch(() => undefined);
  } finally {
    try {
      if (!isPublicPath(window.location.pathname)) {
        window.location.assign(redirectTo);
      }
    } catch {
      /* ignore */
    }
    // Allow retry if redirect did not unload (already on public path).
    ending = false;
  }
}

export function isSessionRevokedError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    message.includes('session was revoked') ||
    message.includes('id-token-revoked') ||
    code === 'auth/id-token-revoked' ||
    code === 'auth/user-token-expired' ||
    code === 'auth/user-disabled' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-user-token'
  );
}
