MoveRoute — Silent Updates & Route Stability Patch
Based on user's MoveRoute_Latest_Source.zip (15 Dec 2026).

WHAT IS IN THIS ZIP (ONLY MODIFIED FILES)
- public/lib/parcel.js: 15-second background refresh for Customer/Captain Parcel when visible; avoids replacing active forms, expanded details, or identical data. No manual refresh required for background checks.
- public/panels/operations.js: 15-second Captain Moves list polling without resetting Captain navigation to Rides or replacing whole page; preserves editing focus.
- public/mr-pilot-ux.js: deduplicates concurrent road-routing calls for an unchanged pickup GPS and destination; existing session cache retained.
- tests/stability-polling.test.mjs: static regression checks for 3 changes and ride-stage controls.

ALREADY PRESENT IN THE SOURCE / EARLIER PATCHES (NOT REIMPLEMENTED HERE)
- Rides polling, 24-hour Captain photo time gate, live trip sharing (expiring token), SOS database/admin alert, scheduled ride flow, Captain earnings, OTP/payment/rating lifecycle. Those components still require real-phone testing.
- This ZIP does not install native Firebase Cloud Messaging, Android foreground location service, or background buzzer. User's uploaded latest ZIP does not include their native/customer or native/captain Android projects. These features cannot be verified or safely delivered as an APK from this archive.

INSTALL — VS CODE POWERSHELL
cd C:\Users\Motisons\Downloads\moveroute-github-20261214-144311
# Make sure you committed/backed up prior changes before extracting.
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Silent_Polling_Route_Stability.zip" -DestinationPath . -Force
node --test tests/stability-polling.test.mjs
npm install
npm run build
# Review git diff first, make sure no secrets are staged.
git status --short
git add public/lib/parcel.js public/panels/operations.js public/mr-pilot-ux.js tests/stability-polling.test.mjs README_STABILITY_UPDATE.txt
git commit -m "Stabilize Parcel and Moves polling and prevent duplicate route requests"
git push origin main

MANUAL TWO-PHONE TEST CHECKLIST (NOT COMPLETED BY THE AUTHOR)
1. Captain log in, verify daily photo gate. Try offline/online repeatedly; time must not reset without an accepted fresh photo.
2. Customer books Bike, Auto, Cab trips. Verify quoted kilometers vs an independent route, and re-enter destination to verify one recalculation.
3. While Customer types in Parcel form, wait 30 seconds. Inputs and scroll must not reset. On second phone update Parcel status; watch changes in foreground.
4. Captain goes to Moves. Wait 30 seconds; app should not jump to Rides. Test remote move updates, editable forms, scrolling.
5. Ride requested -> offered -> accepted -> arrived -> pickup OTP -> in_progress -> completed -> cash/UPI marked collected -> rating. Confirm visibility of code/chat/maps at each stage and verify on both devices.
6. Create private trip link while accepted; confirm status/location works while app has permission, expires, and no phone/OTP revealed.
7. Send test SOS for active ride; check Admin notifications and email independently. SOS does not replace calling 112.
8. Lock Captain device for 5 minutes; test push delivery and location. Not included in this web patch: native Android permissions, foreground service, Firebase credentials/config are required. Android DND restrictions can block alert sound.
9. Admin pricing: change a setting, save, reload, verify persistence. Test included kilometers of 2.
10. Test emergency safety and production-traffic load before publishing.

KNOWN LIMITATIONS
- Public Photon/OSRM/OpenStreetMap endpoints are best-effort and not a guaranteed production routing SLA.
- Scheduled matching still relies on app-triggered polling; an independent scheduler is needed for guaranteed dispatch.
- Background web polling pauses when tabs/apps are hidden, as browsers require.
- Face-photo upload is not biometric anti-spoof liveness verification.
- Daily earning figures are recorded payment estimates and need reconciliation.
- No database migration or APK reinstall for this particular patch.
- npm ci will fail if package-lock and package.json are unsynced; run npm install locally to reconcile them, then review lock changes.
