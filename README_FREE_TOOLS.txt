MoveRoute free add-on: SOS dialer, explicit trip summary sharing, Captain earnings CSV.

IMPORTANT: This is not a complete all-features implementation. It does not implement
scheduled bookings, background GPS, push delivery, live location sharing, or reliable
maps/routing. These require integration with your ACTUAL latest repository and real tests.

Installation (PowerShell from project root):
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Free_Safety_Reports_Kit.zip" -DestinationPath . -Force
  node scripts/apply-free-tools.mjs
  node --test tests/free-tools.test.mjs
  npm run build

After successful build:
  git add public/site.js public/mr-free-tools.js public/mr-free-tools.css scripts/apply-free-tools.mjs tests/free-tools.test.mjs README_FREE_TOOLS.txt
  git commit -m "Add free ride safety shortcuts and Captain CSV report"
  git push origin main

No DB migration. No new Android APK needed for this server-loaded addon.
SOS opens phone dialer 112; does NOT automatically notify admins or emergency dispatch.
Share trip is a static text summary; it is NOT a live tracking URL.
The earnings CSV is an estimate calculated from existing completed rides, not a payout reconciliation.
For full stability/scheduling/notifications integration, upload a fresh ZIP of your real current
repo EXCLUDING node_modules, .git, .next, .env*, local.properties, and google-services.json.
