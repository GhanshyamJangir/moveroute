MoveRoute - Customer ride cancellation and drop location UX fix

Files changed:
- lib/ride-api.js
- lib/ride-drop-geo.js
- public/lib/rides.js

1) Fixed a JavaScript name collision in ride action handling: a local variable named notify was shadowing the imported database notification function. This could throw a server error and roll back ride cancellations and other actions.

2) Removed the manual destination coordinate/Google Maps pin field from Customer ride booking. Customer can book after entering an address and allowing pickup GPS.

3) When ride is in progress and Customer actually reaches destination, Customer taps "Confirm drop location". The phone must allow GPS. This saves the current location without showing coordinate fields.

4) Captain's complete action compares fresh Captain GPS to Customer's saved drop GPS, with existing accuracy and proximity rules. This is a comparison of two phone locations, NOT authoritative verification of the typed address. It requires both people to participate at the actual drop.

5) No database migration required if the previous Drop GPS update migration was completed.

Install via PowerShell in project root:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Ride_Cancel_No_Coordinates_Fix.zip" -DestinationPath . -Force

git add lib/ride-api.js lib/ride-drop-geo.js public/lib/rides.js README_CANCEL_DROP_FIX.txt
git commit -m "Fix ride cancellation and simplify drop GPS confirmation"
git push origin main

Testing:
- Customer cancels a searching/assigned ride, verify status Cancelled and notification.
- Customer creates a ride without entering coordinates.
- During an active ride, Customer taps Confirm drop location when at destination.
- Captain taps Verify drop GPS & complete with payment received; GPS match must be within existing limit.

Caution: Customer confirmation can be made before reaching the typed address; without route/geocoding, the system cannot independently verify that address matches GPS. Add address geocoding/native safety safeguards before production.
