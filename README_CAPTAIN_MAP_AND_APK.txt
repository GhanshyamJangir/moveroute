MoveRoute pilot improvements (FREE / NO NEW ANDROID APK REQUIRED FOR WEB CHANGES)

- Forgot Password link centred below Create Account.
- Captain screen idle map using Leaflet/OpenStreetMap tiles: this is NOT embedded Google Maps.
- Demand circles are aggregates of pickup coordinates of >=3 rides per approximate 2.2km cell in the past 7 days; never fake hotspots. Orange/red shows relative past demand, not forecast.
- Auto GPS: while Captain Rides screen is open and online, watchPosition resumes automatically after first successful permission. Phone may stop GPS in background. Denying permission disables automatic retry until manual Share GPS click.
- Sound preference is saved. Buzzer on locked phone / Silent / DND mode cannot be guaranteed by web code.
- The ride API/schema must contain rides.pickup_lat and rides.pickup_lng. No migration added.
- Leaflet via unpkg CDN and OSM public tile server for small-scale pilot; follow usage policy and migrate to dedicated map tiles for public/high volume launch.

Installation from repository root:
  Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Captain_AutoGPS_Map_APK_Folder.zip" -DestinationPath . -Force
  node scripts/apply-captain-map-auto.mjs
  npm run build
  git add app/api/captain-demand/route.js public/lib/captain-idle-map.js public/captain-experience.css public/lib/rides.js public/site.css scripts/apply-captain-map-auto.mjs scripts/collect-android-apks.ps1 README_CAPTAIN_MAP_AND_APK.txt
  git commit -m "Add captain idle map and foreground auto GPS"
  git push origin main

Captain APK folder separation (no rebuild/reinstall):
  .\scripts\collect-android-apks.ps1
This copies existing debug APKs to releases/android/MoveRoute-Captain.apk and MoveRoute-Customer.apk without mixing. Does not change installed phone apps.

WARNING: This patch is for the most recent MoveRoute rides.js architecture (Dec 15 2026). If script says Unsupported rides.js, DO NOT force the patch. Provide latest repo ZIP.
