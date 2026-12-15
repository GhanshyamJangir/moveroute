MOVERO UTE - NO-API-KEY MOBILE INSTALL PATCH
============================================
This patch adds real, no-paid-API PWA install support for Customer and Captain,
minimal network connectivity indication, app icons and safe static caching.
It does NOT replace any ride/payment/OTP/profile code and does not require SQL.

1) WHAT IS INCLUDED
- Customer manifest: /customer.webmanifest, launch URL /customer
- Captain manifest: /captain.webmanifest, launch URL /picker
- Icons at 192 / 512 px (simple placeholder branding; replace before Play Store)
- Browser install prompt only where supported; dismissible
- Offline connection banner
- Service worker that caches public icons/manifest ONLY.
  No private booking, documents, authenticated pages or API response caching.
- scripts/check-free-launch.mjs for validation

2) APPLY FROM PROJECT ROOT IN VS CODE POWERSHELL
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Free_Mobile_Launch_Starter.zip" -DestinationPath . -Force
node scripts/check-free-launch.mjs
npm run build
git add app/layout.js public/app-install.js public/moveroute-sw.js public/customer.webmanifest public/captain.webmanifest public/icons/moveroute.svg public/icons/moveroute-192.png public/icons/moveroute-512.png scripts/check-free-launch.mjs FREE_LAUNCH_README.txt
git commit -m "Add free installable customer and captain mobile web apps"
git push origin main

3) MOBILE TEST
Android Chrome: open https://moveroute.vercel.app/customer or /picker.
If the Install button appears, use it. Otherwise Chrome > menu > Add to Home screen.
Verify each icon launches the appropriate panel, login remains secure, booking
works, offline banner appears when disconnected, and recovers on reconnect.
PWA installation does not guarantee all phone/Chrome versions offer an install prompt.

4) NOT IMPLEMENTED BY THIS PATCH
- Google Maps in-app SDK, road distance and ETA: require provider setup and usage billing.
- Native app background GPS, locked-phone ride alarms, FCM push: require Android
  project, Firebase configuration, OS permissions and device-specific testing.
- Play Store Android AAB signing, closed test, store listing, policy review.
- Verified payment gateway, driver KYC/licensing, SOS dispatch, account deletion.
- iOS native builds.
- This is an installable WEB APP, not yet a Play Store submission.
- Phone Silent/DND sound overrides are NOT guaranteed and cannot be forced via web.

5) COST-SAVING LAUNCH ROUTE
First test both PWAs for free on two Android phones, using existing Vercel hosting.
Re-use Next.js backend. Use free Android Studio/Capacitor tooling for native AAB
later. Firebase Cloud Messaging offers no-cost messaging, but needs configuration.
The Play Console registration fee, transport licences, insurance, any provider
API overages and hosting are still real costs.

6) IMPORTANT BEFORE PUBLIC RELEASE
Do not submit an app without a real privacy policy, account/data deletion route,
required driver safety documents, regulatory clearance, proper Android permissions
and a full live two-phone ride/parcel/payment/cancellation test.

This ZIP contains only newly added / modified files. It intentionally avoids
older ride/parcel patches that could overwrite the latest deployed bug fixes.
