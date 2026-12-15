MoveRoute no-paid-key mobile pilot patch, 15 Dec 2026

Includes:
- Customer: distance (km) auto-calculated from pickup phone GPS + geocoded destination by routing providers; route preview and ETA. Manual distance, external Check Route button and confirm-details checkbox are hidden. Submit retains backend consent semantics; pressing Find My Captain is the explicit confirmation.
- Customer: responsive Parcel CSS fixes on small screens.
- Captain: registered vehicle icon on Rides tab (Bike / Auto / Cab / Truck).
- Captain: idle map hidden when an incoming or active ride card exists; controlled by existing ride status controller after completion.
- Active rides: direct 112 emergency call shortcut and share-trip text (NOT a realtime location-sharing system).

IMPORTANT limitations:
- Map is OpenStreetMap/Leaflet, NOT paid Google Maps. The public Photon and OSRM demo services are rate-limited and not a guaranteed commercial production route API. Test on real locations and plan contracted/self-hosted routing for public launch. Destination matching can be inaccurate; matched location is displayed.
- Phone GPS permission must be enabled. Booking will stop with clear message if route or GPS cannot be resolved. Do not use straight-line fallback for fare.
- Background GPS, locked-phone push notifications, SOS dispatch, and native permissions cannot be retrofitted into an installed APK solely by deploying website code.
- Scheduled rides, genuine continuously updating share-trip tracking, verified 24x7 SOS, Google Maps native navigation are NOT implemented here. These require DB/backend work, map provider, native integration and testing. Do not market as finished.

Install in the real MoveRoute project ROOT:
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Pilot_Auto_Distance_Parcel_CaptainMap_Fix.zip" -DestinationPath . -Force
  node scripts/apply-pilot-ux.mjs
  npm run build
  git add public/site.js public/mr-pilot-ux.js public/mr-pilot-ux.css app/api/ride-road-estimate/route.js app/api/captain-vehicle/route.js scripts/apply-pilot-ux.mjs README_MOVE_ROUTE_PILOT.txt
  git commit -m "Improve free mobile routing parcel layout and Captain ride map"
  git push origin main

No database migration. No APK reinstall for web changes when your Capacitor apps load the live Vercel URL. Check Vercel READY and fully reopen installed apps.

Testing:
1. Customer permit pickup GPS; enter address with locality/city. Blur destination. Check displayed matched place, distance, ETA and route map before booking; do NOT book if matched place is incorrect.
2. Check fare updates after auto-distance. Verify successful booking and cancellation separately.
3. Captain check icon matches registered vehicle and that idle map hides when offer/active trip appears, returns when no active offer/ride.
4. Test Parcel screen at 320, 360, 390 and 430 px widths.

Dependencies: existing MoveRoute lib/auth.js, lib/db.js and API session.
