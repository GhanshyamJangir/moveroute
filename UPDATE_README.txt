MoveRoute Captain Payment + Mobile UI + Google Maps handoff update

Only changed files:
  lib/ride-api.js
  db/ride-system.sql
  public/lib/rides.js
  public/panels/operations.js
  public/site.css

What changes:
  - Captain Online / Offline toggle at top center; it uses existing presence API.
  - Captain Profile tab now contains Sign out; Ride/Parcel/Moves remain.
  - Improved responsive spacing and reduced explanatory text on Captain ride panel.
  - During an in-progress ride, Captain sees fare collection form (Cash or Direct UPI).
    Confirmation of money received is required before completing a ride.
    This records a Captain-reported payment, not a verified bank transfer.
  - Payment method/status/time stored in rides table and shown in Customer/Captain/Admin history.
  - Google Maps preview/navigation links use Maps URLs, requiring no API key.
    This opens Google Maps; it does NOT provide embedded live maps, automatic
    road-distance pricing, route tracking, or in-app turn-by-turn navigation.

DEPLOY (PowerShell in project root after extracting ZIP):
  node --env-file-if-exists=.env.local scripts/migrate-rides.mjs
  git add db/ride-system.sql lib/ride-api.js public/lib/rides.js public/panels/operations.js public/site.css
  git commit -m "Add ride payment confirmation and compact Captain controls"
  git push origin main

Run migration BEFORE code deployment, as the new code expects payment columns.
No new external credentials are needed for Google Maps URL links.

For a truly embedded Google map like a ride-hailing app, Google Maps Platform
Maps JavaScript API + Routes API with restricted key and billing would be required.
Do NOT put unrestricted Google API keys into source code or public ZIPs.

Limitations: This change does not add online collection via payment gateway,
payment settlement/refunds, background location, or OS-level alert overrides.
No real-device ride and payment tests were run in this environment.
