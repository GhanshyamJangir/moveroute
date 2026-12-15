MoveRoute / Rapido + Ola inspired ORIGINAL mobile UX layer (not a copy of either app).

WHAT WORKS IN THIS PATCH
* Reorganizes the existing Customer/Captain views on phones (fixed bottom navigation, compact booking cards, clearer CTA buttons, larger idle Captain map).
* Customer Rides: Home/Work locally-saved destination shortcuts. Type pickup/drop, then Save current and choose Home/Work. Shortcuts are saved in this phone/browser only and do not sync across devices.
* Existing booking/dispatch, OTP, payment, approval, notifications and backend remain unchanged.
* Existing installed Android WebView apps can load this over the live site after deployment; no new APK is required.

NOT IMPLEMENTED BY THIS PATCH
* Google Maps SDK inside the app, traffic ETA, automatic distance calculation, Google Places autocomplete, scheduled rides, wallet, real-time live map routing, SOS dispatch, verified demand predictions, Android background location, lock-screen buzzer.
* These require substantial backend/Android integration, configuration, provider selection and real phone testing.
* Latest project was not uploaded in this turn. Installer validates public/site.js and leaves ride/account backend files untouched. Screens may vary if existing markup differs.

INSTALL (PowerShell, from repo root):
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Ride_Mix_Original_UI_Update.zip" -DestinationPath . -Force
node scripts/apply-ride-mix-ui.mjs
npm run build

git add public/site.js public/ride-mix-ui.js public/ride-mix-ui.css scripts/apply-ride-mix-ui.mjs README_RIDE_MIX_UI.txt
git commit -m "Refine customer captain mobile ride UI"
git push origin main

If `npm run build` fails, do not deploy; share first error. Back up your existing repo first.
No database migration or native APK rebuild required for this patch.
