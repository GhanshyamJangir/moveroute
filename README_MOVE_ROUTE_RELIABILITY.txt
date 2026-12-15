MoveRoute reliability/security + scheduler update (15 Dec 2026)

WHAT IS ACTUALLY IMPLEMENTED
- Existing ride dispatch rejects Captains whose daily verification photo is older than 24 hours.
- Admin parcel manual assignment rejects Captains with expired daily photo.
- Captain cannot go Online without a verification photo newer than 24 hours. Going Offline remains allowed.
- Authenticated GET /api/dispatch-tick starts searching for due scheduled rides and reassigns expired ride offers, even without an open app, if triggered by an external scheduler.
- Optional GitHub Actions schedule checks every 5 minutes. Scheduled actions may be delayed or suspended by GitHub; this is not guaranteed exact-time dispatch.
- Existing Rides/Parcel/Moves silent polling, SOS, trip-sharing, OTP, payment, and CSV code is left untouched. This ZIP does NOT claim to fix all pre-existing errors.

IMPORTANT PRECONDITIONS
- Existing db/captain-live-check.sql and db/ride-scheduling.sql must already be migrated. If not, first run the migration scripts from your earlier ZIP.
- In Vercel, create an environment variable named CRON_SECRET with a random >=32-character secret. Do NOT commit it to Git.
- In GitHub repo Settings -> Secrets and variables -> Actions, create:
    MOVEROUTE_DISPATCH_URL = https://moveroute.vercel.app/api/dispatch-tick
    MOVEROUTE_CRON_SECRET = same CRON_SECRET value as Vercel
- The GitHub workflow is opt-in through its secrets; keep it disabled/remove the workflow if the service is not ready.

POWER SHELL COMMANDS (VS Code terminal)
cd C:\Users\Motisons\Downloads\moveroute-github-20261214-144311
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Reliability_Scheduling_Photo_Security_Update.zip" -DestinationPath . -Force
node scripts/apply-reliability.mjs
node --test tests/reliability-source.test.mjs
npm install
npm run build

Once successful:
git status --short
git add lib/ride-api.js lib/parcel-api.js app/api/dispatch-tick/route.js .github/workflows/moveroute-dispatch.yml scripts/apply-reliability.mjs tests/reliability-source.test.mjs README_MOVE_ROUTE_RELIABILITY.txt
git commit -m "Enforce 24-hour Captain verification and schedule secure dispatch"
git push origin main

TESTING CHECKLIST (physical phones / live deployment REQUIRED)
[ ] Captain photo expired: Going Online blocked.
[ ] Captain photo renewed: can go Online and share location.
[ ] Admin manual parcel assignment rejects expired captain, accepts verified one.
[ ] Expired Captain never receives a new ride offer.
[ ] Scheduled booking activates around 10 minutes before pickup when scheduler is running.
[ ] Customer->Captain accepts->pickup OTP->ride starts->completed->cash/UPI->rating.
[ ] Customer Parcel pickup/delivery OTP and completed payments.
[ ] Active trip share link expires, no phone/OTP data exposed.
[ ] SOS alert is stored in Admin panel and notification/email delivery is verified.
[ ] Customer and Captain forms preserve typed data during silent updates.
[ ] Day earnings + commission match actual database records.

NOT COMPLETED BY THIS ZIP
- Android screen-locked FCM push alerts, native full-screen buzzer, Android foreground service GPS. These require native/customer and native/captain Android Studio projects, user permissions, Firebase configuration, APK rebuild, and real phone checks. The uploaded MoveRoute_Latest_Source.zip did not include these projects.
- Face liveness or identity matching: a photo upload alone is not fraud-proof verification.
- OSRM/Photon public maps/routing are best-effort testing infrastructure, not commercial SLA or guaranteed precise ETA.
- Actual two-phone and production payment testing cannot be simulated by a source-code test.

Security: Do not upload .env, API keys, google-services.json, local.properties, or signing keys.
