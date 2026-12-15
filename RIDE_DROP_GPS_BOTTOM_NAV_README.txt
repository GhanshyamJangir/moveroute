MoveRoute - destination GPS verification and Captain bottom home navigation

This ZIP contains only the updated/new files. Copy into the ROOT of the existing GitHub project.

What's new
1. Customer Ride booking: requires a destination GPS pin. Enter latitude, longitude from Google Maps, e.g. 26.9124,75.7873, or paste a full Google Maps URL containing the coordinates. Shortened maps.app.goo.gl links will not work until expanded to a full Maps URL.
2. Customer with an older ACTIVE ride: can add/update the destination pin on the ride card. This is required before Captain can complete that ride.
3. Captain Complete Ride: obtains fresh foreground browser GPS with high accuracy, verifies location is within 250 metres of customer-selected destination, has reported GPS accuracy <=150 metres, and fix age <=30 seconds. Server blocks completion on failure and shows a retry/error message. Only after success is payment recorded, status completed and rating unlocked for new rides.
4. Customer and Captain legacy completed rides with no destination pin retain historical rating eligibility.
5. Captain four-tab bottom bar: Rides, Parcel, Moves, Profile. Online/Offline switch stays at top; Sign out stays in Profile. Admin layout unchanged.

Important limitations
- Google Maps links are used only to identify a saved destination GPS pin, NOT for automatic geocoding or navigation/route distance in this update.
- GPS is obtained via browser Geolocation API in the foreground; it can be inaccurate indoors and is not tamper-proof. This is not a substitute for production-grade native anti-spoofing/location attestation.
- It cannot verify a destination from a text address alone; Customer must provide a GPS pin.
- Do not collect payment until location verification passes; there is no automatic payment gateway in the current version.

PowerShell setup from MoveRoute Git repository root
1. Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Drop_GPS_Captain_BottomNav_Update.zip" -DestinationPath . -Force
2. node --env-file-if-exists=.env.local scripts/migrate-ride-drop-verification.mjs
3. node --test tests/ride-drop-verification.test.mjs
4. git add db/ride-drop-verification.sql scripts/migrate-ride-drop-verification.mjs lib/ride-drop-geo.js lib/ride-api.js lib/app-experience-api.js public/lib/ride-drop-pin.js public/lib/rides.js public/lib/app-experience.js public/panels/operations.js public/site.css tests/ride-drop-verification.test.mjs RIDE_DROP_GPS_BOTTOM_NAV_README.txt
5. git commit -m "Verify ride drop GPS and move Captain tabs to bottom"
6. git push origin main

Run the SQL migration BEFORE the new application deploys. It is additive and does not delete previous records.
