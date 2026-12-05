# Security Configuration Checklist

This document tracks the security improvements made to the tuition-portal project and outlines manual configuration steps required by administrators.

## 1. Automated Security Headers (Implemented)
The following HTTP security headers have been globally implemented via `next.config.ts`:
- **Content-Security-Policy (CSP):** Restricts scripts, styles, fonts, and images to known sources (self, Supabase, YouTube). Automatically enables `upgrade-insecure-requests` in production.
- **X-Frame-Options:** `DENY` (Prevents clickjacking by blocking the site from being embedded in iframes).
- **X-Content-Type-Options:** `nosniff` (Prevents browsers from MIME-sniffing a response away from the declared content-type).
- **Referrer-Policy:** `strict-origin-when-cross-origin` (Reduces referrer leakage when navigating to external sites).
- **Permissions-Policy:** Restricts access to sensitive browser features (camera, microphone, geolocation, etc.) to prevent abuse.
- **Strict-Transport-Security:** production only, `max-age=63072000`.
- **Cross-Origin-Opener-Policy:** `same-origin`.
- **X-Powered-By:** Removed Next.js powered-by header for information obscurity.
- Note: the CSP still allows `'unsafe-inline'` scripts (needed by the inline theme script; a nonce would force every page to render dynamically).

## 2. Supabase Security Audit (Completed)
- **Environment Variables:** Analyzed client/server separation. `SUPABASE_SERVICE_ROLE_KEY` is securely kept server-side only in API routes and server actions.
- **RLS Policies:** `20260406_strict_rls_policies.sql` enables RLS on all tables. Its profile update policy only pinned `role`, so students could change other protected columns on their own row (`is_active`, session lock, `must_change_password`, `email`). Fixed by `20261120_security_hardening.sql` (trigger) together with server-side writes of `must_change_password`.
- **Release dates:** the student recording/material item routes now refuse items whose `release_at` is in the future, matching the student lists.
- **Single-device login:** the lock is set before the forced password-change redirect; the device fingerprint uses browser family + OS (not the full version string), so browser updates no longer log students out.
- **Ending a stale session:** pages no longer change cookies while rendering (that caused an HTTP 500). A stale session is sent to `/auth/session-ended`, which re-checks the lock, signs out **only that session** (`scope: "local"`), clears that browser's lock cookie, keeps the newer device's lock and session, and shows the login message. A current session is never signed out there.
- **Login throttle:** after 8 failed sign-ins for one email within 15 minutes, further attempts are paused (on top of Supabase's per-IP limits).
- **Console Logs:** Investigated frontend logs; no exposed secrets or tokens found. 

---

## 3. Manual Security Tasks Required 

The following steps must be completed manually in your external services to ensure full protection.

### A) Supabase Configuration
- **Storage Buckets:** 
  - `materials` is private (`20260622_security_audit_fixes.sql`); students receive 60-second signed URLs after an access check.
  - `thumbnails` and `promotions` are public buckets for images. After `20261120_security_hardening.sql`, files still load by URL but the bucket contents can no longer be listed anonymously.
  - **Apply `supabase/migrations/20261120_security_hardening.sql` only after the matching app code is deployed.**
- **Auth Rate Limits:** 
  - Go to **Supabase Dashboard > Authentication > Rate Limits**. Ensure proper rate limiting is enabled for email/password sign-ins to prevent brute force attacks.
- **Allowed Redirect URLs:** 
  - Go to **Authentication > URL Configuration** and ensure only your specific domains (`https://mathslk.online`, `http://localhost:3000`) are listed in the Site URL and Additional Redirect URLs.

### B) Vercel WAF / Firewall Configuration
To prevent Auth Abuse (brute-forcing, scraping), enable Vercel's Web Application Firewall (WAF) or Edge Middleware rate limiting:
- **Enable Managed Rules** if available on your Vercel plan.
- **Add Custom Rules** to challenge or rate-limit repeated requests to sensitive paths:
  - `/login`
  - `/forgot-password`
  - `/reset-password`
  - `/admin/*`
  - `/api/admin/*`

### C) Domain-based Email Authentication
Avoid using personal Gmail accounts for transactional emails.
- Configure domain-based emails (e.g., `support@mathslk.online`, `admin@mathslk.online`).
- Set up **SPF**, **DKIM**, and **DMARC** records in your DNS provider (e.g., Cloudflare, Namecheap) to prevent spoofing and ensure high email deliverability.

### D) Environment Variable Management
- Verify in **Vercel Project Settings > Environment Variables** that Production, Preview, and Development variables are properly isolated.
- Ensure no sensitive secrets (like API keys intended for the server) are prefixed with `NEXT_PUBLIC_`.

---

## 4. Post-Deployment Testing Checklist

After the next production deployment, please verify the following:

- [ ] Inspect network requests on the live site (F12 > Network tab). Click on the main document request and ensure the new security headers are present.
- [ ] Confirm the site loads without CSP errors in the browser console.
- [ ] Ensure public images (thumbnails, promotional images) load correctly.
- [ ] Verify YouTube videos can be played within the modal/player on the recordings page.
- [ ] Verify that students can log in, access their dashboard, and download/view PDF materials.
- [ ] Ensure the admin panel and file upload features remain fully functional.

---

## 5. Hardening migration: rollout and rollback

**Rollout order:** deploy the application first, then apply
`supabase/migrations/20261120_security_hardening.sql`. (The older application clears the forced
password-change flag with the student's own session, which the migration blocks.)

**Rollback order (rehearsed locally):**
1. With the new application still running, run
   `supabase/rollbacks/20261120_security_hardening_rollback.sql`. The new application keeps working
   on the rolled-back schema (first-login password change, sign-in, playback and PDF were verified).
2. Only then, if needed, restore the previous application version.
Never restore the previous application while the migration is still applied: first-login students
would be stuck on the change-password page.

**Protections the database rollback removes:**
- Students can again change protected columns on their own profile row through the API:
  `is_active` (undo a deactivation), `must_change_password`, `current_session_lock` and
  `current_session_user_agent_hash` (defeat the single-device rule) and `email`. (`role` stays
  protected by the RLS policy.)
- Anonymous callers can again run `has_active_enrollment` / `has_valid_enrollment` for any user id.
- Anyone can again list the contents of the public `thumbnails` and `promotions` buckets
  (file URLs worked before and after).
- The failed-login lookup index is dropped (the login throttle still works, just without the index).

**Protections that also disappear if the previous application is restored:**
- Future-dated recordings and PDFs become reachable through the direct item APIs.
- First-login students no longer get a device lock until their next sign-in.
- Stale sessions return an HTTP 500 instead of a clean return to the login page; a stale
  sign-out would also end the newer device's session (global sign-out).
- The per-email login throttle, upload type checks, admin-target guards and the 8-character
  minimum for new passwords are removed.

