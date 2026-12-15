MoveRoute - Ride stage, silent screen updates, Admin ride pricing editor, daily Captain photo

What changes
1. Customer pickup code is displayed only before the ride starts, not during/after ride.
2. Call/Chat between Customer and Captain are available only during Accepted/Arrived, not after pickup verification. Server also blocks chat after ride starts.
3. Navigation/route controls disappear after Completed/Cancelled.
4. Ride view avoids replacing identical markup on every 5-second server poll. Admin settings inputs are not replaced while an input is focused.
5. Admin settings allow existing Included kilometres=2. Both form and server validate 1-20, without changing the stored existing value.
6. Captain must take a fresh photo on the first Online action and again 24h after the most recent check, regardless of Online/Offline cycles. Server-side dispatch and parcel manual assignment block Captains with an expired check. Already active rides can still finish.

Privacy / limits
- Photo check is a fresh upload request, NOT biometric identity matching or fraud-proof liveness detection.
- The photo is stored in the existing PostgreSQL database as binary data; manage retention and access before public launch.
- Camera UI's capture="user" is a camera hint; availability and whether gallery is offered depend on Android/WebView.
- Existing installed APKs can load this WEB update on app reopen after Vercel deploy. This does NOT enable guaranteed locked-phone/background GPS or a silent-mode buzzer.
- This ZIP does NOT replace existing ride, payment, or Firebase code. Script changes existing source after checking expected markers.

Required prerequisites
- Previous ride peer-chat update must already be applied.
- Previous Captain top Online/Offline toggle must already exist in public/panels/operations.js.
- Do not use git add . or upload .env, google-services.json, Android build outputs or credentials.

From MoveRoute PROJECT ROOT in Windows VS Code PowerShell:
cd C:\Users\Motisons\Downloads\moveroute-github-20261214-144311
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Ride_Stage_Admin_Pricing_Daily_Photo_Fix.zip" -DestinationPath . -Force
node scripts/apply-ride-stage-live-photo.mjs
node --env-file-if-exists=.env.local scripts/migrate-captain-live-check.mjs
npm run build

git add public/lib/rides.js public/mr-ride-finishing.js public/panels/operations.js public/lib/captain-live-photo.js public/captain-live-photo.css app/api/ride-peer-chat/route.js app/api/captain-live-check/route.js lib/ride-api.js lib/parcel-api.js db/captain-live-check.sql scripts/apply-ride-stage-live-photo.mjs scripts/migrate-captain-live-check.mjs README_RIDE_STAGE_ADMIN_LIVEPHOTO.txt
git commit -m "Fix ride stages admin pricing edits and daily Captain photo"
git push origin main

Run database migration successfully BEFORE pushing server code. If installer says 'Unknown version', STOP and supply latest project files; do not overwrite modules with older ZIP files.

Live manual checks after Vercel deployment Ready:
- Admin: Pricing & Dispatch: type values, ensure fields do not flicker, save, refresh to verify persistence.
- Customer: pickup code shown until Captain verifies, hidden once ride is In Progress.
- Customer/Captain: Call/Chat hidden at In Progress; Captain navigation hidden after Completed.
- Captain: first Online => photo required; second Online within 24h => no repeat; expire 24h => photo required again. Try both rides and parcels.
- Check two phones with current APKs. Automated checks are not a substitute for actual live-app testing.
