import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const countResult: { count: number | null; error: unknown } = { count: 0, error: null };
const builder = {
  select: vi.fn(() => builder),
  eq: vi.fn(() => builder),
  gte: vi.fn(() => Promise.resolve(countResult)),
};

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(() => ({ from: vi.fn(() => builder) })),
}));

import { isLoginThrottled, LOGIN_FAILURE_LIMIT } from "@/lib/security/login-throttle";

describe("login throttle", () => {
  beforeEach(() => {
    countResult.count = 0;
    countResult.error = null;
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("allows sign-in below the limit", async () => {
    countResult.count = LOGIN_FAILURE_LIMIT - 1;
    expect(await isLoginThrottled("student@example.com")).toBe(false);
  });

  it("pauses sign-in at the limit", async () => {
    countResult.count = LOGIN_FAILURE_LIMIT;
    expect(await isLoginThrottled("student@example.com")).toBe(true);
    expect(builder.eq).toHaveBeenCalledWith("action", "USER_LOGIN_FAILED");
    expect(builder.eq).toHaveBeenCalledWith("actor_email", "student@example.com");
  });

  it("fails open when the lookup errors", async () => {
    countResult.count = 99;
    countResult.error = { message: "db down" };
    expect(await isLoginThrottled("student@example.com")).toBe(false);
  });

  it("does nothing for an empty email", async () => {
    expect(await isLoginThrottled("")).toBe(false);
  });
});
