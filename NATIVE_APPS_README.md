# MoveRoute native Android integration

Two independent Capacitor Android projects are supplied at `native/customer` and `native/captain`. They point to the existing live web application at HTTPS URLs, keeping server/database logic in Next.js.

Run `npm install`, `npx cap add android`, `npx cap sync android`, `npx cap open android` from each native app folder on a PC with Android Studio and SDK. Separate Android package IDs: `in.moveroute.app` and `in.moveroute.captain`.

## What's working or prepared
- Separate native wrapper project per role with Capacitor and Android platform generation commands.
- The web-based parcel service supports admin assignment, two unique one-time codes, in-app notifications and messages, GPS sharing while the app/page is open, reviews and disputes.
- The native app will display the hosted site. Signing, native testing, release build and Play Store uploading remain to be done on the developer's machine.

## Not complete / production blockers
- Continuous background GPS when app minimized/closed needs Android foreground service and active notification, permissions, native location-to-server bridge and consent. Current GPS uses WebView geolocation foreground only.
- Push notifications when the app is closed need a Firebase project, server token storage and FCM sender, handling of deep links and revocation; dependency alone does not enable delivery.
- Route distances are entered manually and GPS links are OpenStreetMap links; commercial turn-by-turn maps and ETA tracking require a routing/maps provider.
- No payments or rider payout automation implemented.
- Real device QA, Google Play disclosures, privacy policy, user data deletion, and location permissions policy need completion before public release.

Do not represent this as ready to publish APK/AAB.
