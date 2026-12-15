MoveRoute: Customer Parcel layout, Stable Ride Distance & Customer/Captain Call + Chat
15 December 2026

INSTALL (PowerShell, in MoveRoute PROJECT ROOT, not native/customer):
  cd C:\Users\Motisons\Downloads\moveroute-github-20261214-144311
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Parcel_Ride_Distance_Call_Chat_Fix.zip" -DestinationPath . -Force
  node scripts/apply-ride-mobile-fixes.mjs
  node --env-file-if-exists=.env.local scripts/migrate-ride-peer-chat.mjs
  npm run build

ONLY AFTER migration AND build succeed:
  git add public/site.js public/lib/rides.js public/mr-pilot-ux.js lib/ride-api.js public/mr-ride-finishing.js public/mr-ride-finishing.css app/api/ride-peer-chat/route.js db/ride-peer-chat.sql scripts/apply-ride-mobile-fixes.mjs scripts/migrate-ride-peer-chat.mjs README_RIDE_MOBILE_FIX.txt
  git commit -m "Fix parcel mobile layout stable routes and secure ride chat"
  git push origin main

What it changes:
- Corrects Parcel form mobile layout, checkbox sizing, input overflow and huge blank areas; reduces extra text.
- Keeps a Customer ride-booking form in place during 5-second status polling, so typed values and route map do not flicker/reset.
- Calculates road distance ONCE for each unchanged origin GPS + destination combination, caching result per browser tab for 30 minutes. Recalculates when pickup/drop changes. Retains truthful road-route failure errors; no invented fare.
- After ride in progress, hides Customer "Google Maps route" and "Captain location" controls. Before that they remain useful.
- Captain ride card: passenger name visible when offered; passenger PHONE, Call and Chat only after acceptance. Removes redundant own Captain name/vehicle details from active ride card. Customer can Call and Chat Captain after acceptance.
- Call opens phone native dialer; chat uses a NEW, authenticated private per-ride database table. Messages refresh about every 5 seconds with the chat window open. It is NOT a WhatsApp clone: no voice/video calls, push message notifications, media sharing, encryption-at-rest or end-to-end encryption. Not available after cancellation.
- Contacts are protected in ride-list response BEFORE accept, not just hidden in the UI.
- No Android APK rebuild required for these web/backend changes when existing apps load Vercel live URL.

Important prerequisites:
- This update is designed to patch the previous PILOT AUTO DISTANCE version, specifically public/mr-pilot-ux.js and public/lib/rides.js.
- If installer reports "Unexpected...", STOP and supply the current code. Do not force-replace it with an older ZIP: earlier fixes might be overwritten.
- The chat migration must be run against the SAME Neon DATABASE_URL Vercel uses, BEFORE deployment.
- npm run build validates bundling, not actual GPS/real-phone functionality. Test with one Customer and one Captain account.
- Existing public OSM/Photon/OSRM pilot route endpoints are best-effort, not production SLA and not Google Maps native SDK. Live location matching and fares must be verified in realistic locations.
- Native background GPS, screen-off buzzer, message push, automatic SMS relay and phone masking are NOT included.

Manual QA:
1. Phone Customer Parcel form on 320/360/390px widths; checkbox should be 18px wide and all content in one column.
2. Customer ride destination typing, GPS permission, distance/map once; wait through two automatic refresh cycles. Distance and map should not change unless pickup/drop changes.
3. Captain sees Customer NAME in offered ride; no phone before Accept.
4. After Captain Accept, both participants see Call (opens dialer) + Chat (in-app). Send 2 messages each direction; verify 5-second polling.
5. Start ride with pickup OTP. Customer map route/Captain location buttons disappear; ride chat remains until completion.
6. Try another account: chat endpoint must return 404, without disclosing numbers or messages.
