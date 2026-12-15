MoveRoute Admin Pricing & Dispatch stability hotfix

This patch fixes the persistent symptom where editing ride pricing is impossible because
5-second background polling replaces the entire input form while typing.
It pauses polling only on Admin > Rides > Pricing & Dispatch, preserving the normal
polling behavior on Ride Requests and on Customer/Captain pages.

Instructions from MoveRoute project ROOT (not native/customer or native/captain):
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Admin_Ride_Pricing_Edit_Fix.zip" -DestinationPath . -Force
  node scripts/fix-admin-ride-pricing.mjs
  npm run build
  git add public/lib/rides.js scripts/fix-admin-ride-pricing.mjs README_ADMIN_PRICING_FIX.txt
  git commit -m "Stop admin ride pricing form resetting during edits"
  git push origin main

No database migration. No APK rebuild or reinstall.

QA: Admin > Rides > Pricing & Dispatch, click Bike base fare, type a new value,
wait 10 seconds (the value should remain), Save, manually Refresh and verify
persisted result. If Save gives a server error, report the error message.

Do not upload .env.local, google-services.json or other private credentials.
