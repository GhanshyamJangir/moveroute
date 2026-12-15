MoveRoute Captain Profile tools & Refresh UI update
===================================================
Changes:
- Captain Trip tools (SOS, Share Trip, Earnings CSV) moves into the existing Captain Profile tab.
- Removes the floating overlay, preserving top-of-Rides Today earnings strip.
- Hides manual Refresh buttons in Ride, Parcel and Captain Moves on Customer/Captain routes only.
- Existing ride 5-second polling, earnings 30-second polling and action-based updates are unchanged.
- Admin Refresh controls are untouched.

Install from the root of your latest MoveRoute project:
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Captain_Profile_Trip_Tools_No_Refresh.zip" -DestinationPath . -Force
  node scripts/apply-profile-tools.mjs
  node --test tests/profile-tools.test.mjs
  npm run build
  git add public/site.js public/mr-profile-tools.js public/mr-profile-tools.css scripts/apply-profile-tools.mjs tests/profile-tools.test.mjs README_PROFILE_TOOLS.txt
  git commit -m "Move Captain trip tools to Profile and hide refresh controls"
  git push origin main

No DB migration or APK rebuild. Only web panel UI changes.
Note: Parcel and Moves do not implement the same live polling as Rides; this patch hides the buttons, not a guarantee of real-time updates in those sections. Reloading those sections or acting on items fetches new data.
