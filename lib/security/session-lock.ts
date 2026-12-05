import { compareUserAgentHash, type UserAgentMatch } from "./ua-fingerprint";

/**
 * Single-device lock decision, shared by page rendering (lib/auth.ts) and the
 * /auth/session-ended route handler, so both always agree on whether a session is stale.
 */

export const SESSION_LOCK_COOKIE = "student_session_lock";

export type SessionEndReason = "other-device" | "device-changed";

/** Messages understood by the login page (see LOGIN_ERRORS in app/login/page.tsx). */
export const SESSION_END_MESSAGES: Record<SessionEndReason, string> = {
  "other-device": "Your account was logged in from another device",
  "device-changed": "Session invalidated. Please log in again.",
};

export type SessionLockProfile = {
  role?: string | null;
  current_session_lock?: string | null;
  current_session_user_agent_hash?: string | null;
};

export type SessionLockResult =
  | { stale: false; uaMatch: UserAgentMatch | null }
  | { stale: true; reason: SessionEndReason };

export function evaluateSessionLock(
  profile: SessionLockProfile | null | undefined,
  lockCookie: string | null | undefined,
  userAgent: string | null | undefined,
): SessionLockResult {
  if (!profile || profile.role !== "student") return { stale: false, uaMatch: null };

  // A newer sign-in elsewhere replaced this browser's lock.
  if (profile.current_session_lock && profile.current_session_lock !== lockCookie) {
    return { stale: true, reason: "other-device" };
  }

  if (profile.current_session_user_agent_hash) {
    const uaMatch = compareUserAgentHash(profile.current_session_user_agent_hash, userAgent);
    if (uaMatch === "mismatch") return { stale: true, reason: "device-changed" };
    return { stale: false, uaMatch };
  }

  return { stale: false, uaMatch: null };
}

export function sessionEndedPath(reason: SessionEndReason): string {
  return `/auth/session-ended?reason=${reason}`;
}
