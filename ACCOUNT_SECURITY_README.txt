MoveRoute: OTP password recovery, native role lock, Admin counts, clean app headers

IMPORTANT
- ZIP is a SAFE PATCH, not a full project. Run commands from repository root, not native/customer.
- Do not use git add . (avoid committing Firebase JSON, credentials, Android binaries).
- OTP is sent via existing Gmail SMTP settings; ensure GMAIL_USER and GMAIL_APP_PASSWORD work.
- Same-phone restriction is BEST-EFFORT only: Android ID can differ when the apps use different signing keys, Android users/work profiles, or modified clients. It does not prevent installation, only different-role account login/registration when both apps report the same native ID. Web use is not blocked. This is not a security barrier. Device lock persists and currently needs database-admin intervention to release.
- Native APKs must be rebuilt after adding @capacitor/device; existing APKs will not use the device lock.
- Existing role status checks and other backend flows remain as-is.

1. From main MoveRoute folder:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Account_OTP_Counts_Device_Role_UI_Update.zip" -DestinationPath . -Force
node scripts/apply-account-security.mjs

2. Android native plugin (both roles):
npm install --prefix native/customer "@capacitor/device@^7"
npm install --prefix native/captain "@capacitor/device@^7"
Push /lib/site changes first, and rebuild APKs with:
Push-Location native/customer
npx cap sync android
Pop-Location
Push-Location native/captain
npx cap sync android
Pop-Location

3. Run database migration (load DATABASE_URL in terminal securely first):
node --env-file-if-exists=.env.local scripts/migrate-account-security.mjs

4. Verify then deploy; NEVER commit .env or google-services.json:
node --check lib/portal-api.js
node --check public/lib/account.js
node --check public/panels/operations.js
npm run build
git add app/api/account-recovery/route.js app/api/admin-account-counts/route.js db/account-security.sql scripts/migrate-account-security.mjs scripts/apply-account-security.mjs lib/portal-api.js public/lib/account.js public/lib/native-role-lock.js public/lib/password-recovery.js public/panels/operations.js public/site.css public/account-security.css native/customer/package.json native/customer/package-lock.json native/captain/package.json native/captain/package-lock.json ACCOUNT_SECURITY_README.txt
git commit -m "Add email OTP recovery, account counts and native role lock"
git push origin main

5. Rebuild Android APKs (use your Java 21 settings), install on test phones.

TESTS
- Customer and Captain login -> Forgot password -> email OTP -> update password -> old password invalid.
- Unknown email returns a nonrevealing result.
- Wrong OTP shows error, max 5 tries, expires after 10 minutes.
- Admin shows Customers/Captains/Approved/Pending counters.
- Same test phone: customer native login then captain native login should be blocked if Android IDs match.
- Browser login remains available. If device ID plugin is unavailable, locking does not activate.

DISCLAIMER: static checks can pass without full phone testing, Firebase delivery or Gmail test.
