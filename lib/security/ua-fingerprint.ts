import crypto from "crypto";

/**
 * Single-device lock helpers.
 *
 * The lock used to hash the complete User-Agent string. Browsers put their full version
 * number in that string, so every automatic browser update logged students out. The
 * fingerprint now uses only the browser family and operating system, which stay the same
 * across updates on the same device. The session-lock cookie remains the primary guard.
 */

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function detectBrowserFamily(userAgent: string): string {
  const ua = userAgent;
  if (/EdgA?\/|EdgiOS\//.test(ua)) return "edge";
  if (/OPR\/|Opera|OPiOS\//.test(ua)) return "opera";
  if (/SamsungBrowser\//.test(ua)) return "samsung";
  if (/Firefox\/|FxiOS\//.test(ua)) return "firefox";
  if (/CriOS\/|Chrome\/|Chromium\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua)) return "safari";
  return "other";
}

export function detectOperatingSystem(userAgent: string): string {
  const ua = userAgent;
  if (/Android/.test(ua)) return "android";
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/CrOS/.test(ua)) return "chromeos";
  if (/Windows/.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/.test(ua)) return "macos";
  if (/Linux/.test(ua)) return "linux";
  return "other";
}

/** Hash of browser family + OS. Stored on login and compared on each request. */
export function userAgentFingerprintHash(userAgent: string | null | undefined): string {
  const ua = userAgent || "unknown";
  return sha256(`v2|${detectBrowserFamily(ua)}|${detectOperatingSystem(ua)}`);
}

/** The previous format (hash of the raw User-Agent). Accepted so existing sessions survive. */
export function legacyUserAgentHash(userAgent: string | null | undefined): string {
  return sha256(userAgent || "unknown");
}

export type UserAgentMatch = "match" | "legacy-match" | "mismatch";

export function compareUserAgentHash(
  storedHash: string,
  userAgent: string | null | undefined,
): UserAgentMatch {
  if (storedHash === userAgentFingerprintHash(userAgent)) return "match";
  if (storedHash === legacyUserAgentHash(userAgent)) return "legacy-match";
  return "mismatch";
}
