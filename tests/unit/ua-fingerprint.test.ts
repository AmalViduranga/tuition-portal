import { describe, expect, it } from "vitest";
import crypto from "crypto";
import {
  compareUserAgentHash,
  detectBrowserFamily,
  detectOperatingSystem,
  legacyUserAgentHash,
  userAgentFingerprintHash,
} from "@/lib/security/ua-fingerprint";

const chromeWin130 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const chromeWin131 =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const edgeWin =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const chromeAndroid =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const safariIphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

describe("single-device fingerprint", () => {
  it("detects browser family and OS", () => {
    expect(detectBrowserFamily(edgeWin)).toBe("edge");
    expect(detectBrowserFamily(chromeWin130)).toBe("chrome");
    expect(detectBrowserFamily(safariIphone)).toBe("safari");
    expect(detectOperatingSystem(chromeAndroid)).toBe("android");
    expect(detectOperatingSystem(safariIphone)).toBe("ios");
    expect(detectOperatingSystem(chromeWin130)).toBe("windows");
  });

  it("stays the same across a browser version update", () => {
    expect(userAgentFingerprintHash(chromeWin130)).toBe(userAgentFingerprintHash(chromeWin131));
    expect(compareUserAgentHash(userAgentFingerprintHash(chromeWin130), chromeWin131)).toBe("match");
  });

  it("changes for a different browser or operating system", () => {
    const stored = userAgentFingerprintHash(chromeWin131);
    expect(compareUserAgentHash(stored, edgeWin)).toBe("mismatch");
    expect(compareUserAgentHash(stored, chromeAndroid)).toBe("mismatch");
  });

  it("accepts the legacy full-User-Agent hash so existing sessions are not logged out", () => {
    const legacyStored = crypto.createHash("sha256").update(chromeWin130).digest("hex");
    expect(legacyUserAgentHash(chromeWin130)).toBe(legacyStored);
    expect(compareUserAgentHash(legacyStored, chromeWin130)).toBe("legacy-match");
  });

  it("handles a missing User-Agent", () => {
    expect(userAgentFingerprintHash(null)).toBe(userAgentFingerprintHash(undefined));
    expect(compareUserAgentHash(legacyUserAgentHash(null), null)).toBe("legacy-match");
  });
});
