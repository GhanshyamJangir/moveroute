MoveRoute - Code-Only Operations Update (December 14, 2026)

This ZIP contains ONLY modified code files, plus this note. It assumes you already installed the earlier parcel + vehicle pricing + Gmail patches.

NEW FEATURES:
- Captain go online / offline in their Small Parcels panel.
- Captain optional location sharing while the app/page is open.
- Online status expires after 90 seconds without a browser heartbeat. It is NOT a background service.
- Admin can view the online Captain roster, vehicle type and last shared GPS pin.
- Admin can assign parcels only to currently online, approved captains of the matching requested vehicle type.
- Admin fare simulator: distance, weight, selected vehicle, priority, commission and estimated Captain share.
- Captain dashboard shows active/completed parcel counts and estimated earnings; NOT an actual payout ledger.
- Delivered parcel records can be printed by Customer, Captain or Admin. Not a tax invoice/payment receipt.

UNCHANGED: Customer booking flow, pickup/delivery codes, Gmail email notifications, house-moving workflow, Android native wrappers.

REQUIREMENTS: Existing PostgreSQL/Neon setup and Vercel deployment. No NEW external API, email provider or map subscription required for this update.

POWERHELL COMMANDS from MoveRoute project root:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Code_Only_Operations_Update.zip" -DestinationPath . -Force
node --env-file-if-exists=.env.local scripts/migrate-parcels.mjs
node --check lib/parcel-api.js
node --check public/lib/parcel.js
git add db/parcel-system.sql lib/parcel-api.js public/lib/parcel.js
git commit -m "Add code-only Captain availability and parcel operations"
git push origin main

CODE LIMITATIONS:
- Road distance remains user-entered; real road distance/ETA and navigation require a mapping/routing data source.
- GPS uses browser geolocation in foreground only; true Android background GPS needs native platform work.
- SMTP Gmail email remains as previously configured and is not replaced by this patch.
- Push alerts when app is closed require native notification implementation and delivery infrastructure.
- Payments, settlement and refunds remain NOT implemented.
- Real device and end-to-end production tests remain pending.
