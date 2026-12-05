import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { evaluateSessionLock } from "@/lib/security/session-lock";
import { userAgentFingerprintHash, legacyUserAgentHash } from "@/lib/security/ua-fingerprint";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

describe("evaluateSessionLock", () => {
  const student = { role: "student", current_session_lock: "lock-B", current_session_user_agent_hash: userAgentFingerprintHash(UA) };

  it("treats the current device as valid", () => {
    expect(evaluateSessionLock(student, "lock-B", UA)).toEqual({ stale: false, uaMatch: "match" });
  });

  it("marks an older device as stale once a newer sign-in replaced the lock", () => {
    expect(evaluateSessionLock(student, "lock-A", UA)).toEqual({ stale: true, reason: "other-device" });
    expect(evaluateSessionLock(student, undefined, UA)).toEqual({ stale: true, reason: "other-device" });
  });

  it("marks the same session replayed from a different browser/OS as stale", () => {
    expect(evaluateSessionLock(student, "lock-B", IPHONE)).toEqual({ stale: true, reason: "device-changed" });
  });

  it("accepts the legacy full-User-Agent hash", () => {
    expect(evaluateSessionLock({ ...student, current_session_user_agent_hash: legacyUserAgentHash(UA) }, "lock-B", UA)).toEqual({ stale: false, uaMatch: "legacy-match" });
  });

  it("never applies to admins or profiles without a lock", () => {
    expect(evaluateSessionLock({ ...student, role: "admin" }, "other", IPHONE).stale).toBe(false);
    expect(evaluateSessionLock({ role: "student" }, undefined, UA).stale).toBe(false);
    expect(evaluateSessionLock(null, undefined, UA).stale).toBe(false);
  });
});

// ---- /auth/session-ended route handler -------------------------------------------------
const state = {
  user: { id: "u1" } as { id: string } | null,
  profile: null as Record<string, unknown> | null,
  lockCookie: undefined as string | undefined,
};
const signOut = vi.fn(async () => ({ error: null }));
const cookieDelete = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }), signOut },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.profile }) }) }) }),
  })),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "student_session_lock" && state.lockCookie ? { value: state.lockCookie } : undefined),
    delete: cookieDelete,
  }),
  headers: async () => ({ get: () => null }),
}));

const { GET } = await import("@/app/auth/session-ended/route");
const call = (ua = UA) =>
  GET(new NextRequest("http://localhost:3000/auth/session-ended?reason=other-device", { headers: { "user-agent": ua } }));

describe("GET /auth/session-ended", () => {
  beforeEach(() => {
    signOut.mockClear();
    cookieDelete.mockClear();
    state.user = { id: "u1" };
    state.profile = { role: "student", current_session_lock: "lock-B", current_session_user_agent_hash: userAgentFingerprintHash(UA) };
  });

  it("ends only this stale session and sends it to /login with the other-device message", async () => {
    state.lockCookie = "lock-A";
    const res = await call();
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("error")).toBe("Your account was logged in from another device");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(cookieDelete).toHaveBeenCalledWith("student_session_lock");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("ends a session replayed from a different browser with the session-invalidated message", async () => {
    state.lockCookie = "lock-B";
    const res = await call(IPHONE);
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("Session invalidated. Please log in again.");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("never signs out a session that is still current, whatever the query says", async () => {
    state.lockCookie = "lock-B";
    const res = await call();
    expect(new URL(res.headers.get("location")!).pathname).toBe("/dashboard");
    expect(signOut).not.toHaveBeenCalled();
    expect(cookieDelete).not.toHaveBeenCalled();
  });

  it("sends an already signed-out visitor to /login", async () => {
    state.user = null;
    const res = await call();
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    expect(signOut).not.toHaveBeenCalled();
  });
});
