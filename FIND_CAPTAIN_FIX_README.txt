MoveRoute Customer & Captain Rides - Find Captain button + concise UI

Files changed:
- public/lib/rides.js
- public/site.css

Fixes:
- Ride booking and action submit handlers read FormData from the actual HTML form.
- A dedicated animated radar now appears while finding a Captain, without the generic logo submit animation.
- Pickup/destination typing and draft state are preserved during polling.
- Removed nonessential instructional paragraphs and repetitive captions from ride booking and Captain availability.
- Retained key fare-estimate, GPS, pickup code and provisional cancellation information.
- No changes to database tables, authentication, existing parcel/moving features or ride pricing logic.

Deploy in VS Code PowerShell from the MoveRoute project root:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Find_Captain_Clean_UI_Fix.zip" -DestinationPath . -Force
git add public/lib/rides.js public/site.css
git commit -m "Fix Find Captain and simplify ride UI"
git push origin main

After Vercel Ready:
- Customer > Rides: fill pickup, destination, distance, choose vehicle.
- Tap Use current location and allow GPS.
- Confirm trip details and tap Find my Captain.
- Expect searching radar animation; ride status is then shown.
- If no matching Captain is online, the request can remain searching.
- Ride booking availability still depends on RIDE_BOOKING_ENABLED and your existing testing allowlist.
