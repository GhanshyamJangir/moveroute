MoveRoute Passenger Rides - code-first auto-dispatch MVP

New service: Passenger Rides (Bike / Auto / Cab), separate from moving and parcel jobs.

What is included:
- Customer ride form: pickup, drop, device GPS pickup, selected ride category, manually-entered travel km, quote.
- Existing approved Captain vehicle type now accepts Cab.
- Captain online/foreground GPS from existing parcel presence API is reused.
- Auto-dispatch: nearest online, document-verified, GPS-active vehicle-matched Captain; one active offer per Captain.
- 45-second default offer expiry, reject and next-Captain offer on the next client polling request.
- Captain acceptance, arrived, customer-only 6-digit pickup code, start, finish.
- Ride history, cancellation before pickup, ratings, support messages and Gmail step notifications.
- Admin ride list, separate ride pricing and auto-dispatch settings, commission.

IMPORTANT PRODUCT LIMITATIONS:
- Admin must set RIDE_BOOKING_ENABLED=true in Vercel to enable actual ride creation. This defaults OFF.
- Do not enable public passenger service before required aggregator/vehicle permits, insurance, safety systems, local licensing and compliance review.
- GPS matching uses straight-line Haversine distance, not road distance or traffic ETA.
- Customer enters an approximate road distance. Fare is an ESTIMATE. No automatic routing, verified distance or payments.
- Requests are processed when an app page polls (about every 10 seconds); no background job processing when all clients are closed.
- Captain GPS requires an open browser/app and permission. Push alerts/background GPS and native Android builds remain pending.
- Public launch requires passenger safety features, escalation/SOS, identity checks, ride sharing and other obligations.

INSTALL (PowerShell, project root):
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Passenger_Rides_Auto_Assign_Update.zip" -DestinationPath . -Force
node --env-file-if-exists=.env.local scripts/migrate-rides.mjs
git add db/ride-system.sql scripts/migrate-rides.mjs lib/ride-api.js lib/portal-api.js public/lib/rides.js public/lib/account.js public/panels/customer.js public/panels/operations.js public/site.css RIDE_UPDATE_README.txt
git commit -m "Add passenger rides and automatic Captain dispatch"
git push origin main

For private testing AFTER compliance review add in Vercel Production:
RIDE_BOOKING_ENABLED=true
Then redeploy.
To disable new ride bookings: RIDE_BOOKING_ENABLED=false (or remove it), redeploy.

Database migration is additive and does not delete old bookings.
Your existing Gmail env vars and PARCEL_CODE_SECRET are reused; do not share them in chat, screenshots or GitHub.
Test with two devices: Customer ride request; approved Captain online with GPS; Captain accepts; arrives; Customer gives pickup code; Captain starts/completes ride.
