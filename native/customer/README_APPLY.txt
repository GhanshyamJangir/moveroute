MoveRoute Customer + Captain original-logo launcher icon and login password eye patch

WHAT IT DOES
- Customer Android launcher: original MoveRoute logo, unchanged.
- Captain Android launcher: same exact original logo with CAPTAIN underneath.
- Generates adaptive launcher resources for Android, including round icon variants.
- Adds show/hide password eye to both login and registration in the hosted Customer/Captain web UI.
- Does not change Firebase google-services.json, Gradle, booking logic or database.

APPLY IN VS CODE POWER SHELL (PROJECT ROOT):
1. Extract ZIP INTO the MoveRoute project root, preserving folders.
   Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Original_Logo_Captain_Eye_Update.zip" -DestinationPath . -Force
2. Run:
   node scripts/apply-brand-eye.mjs
3. Confirm:
   git diff -- public/lib/account.js public/site.css
4. Deploy hosted eye icon fix:
   git add public/lib/account.js public/site.css
   git commit -m "Add password eye toggle to login and registration"
   git push origin main
5. IN ANDROID STUDIO: Build > Generate App Bundles or APKs > Generate APKs.
   Rebuild CUSTOMER and CAPTAIN separately. New launcher icon only appears after you install the freshly rebuilt APK.
   You may need to uninstall the old test APK first if launcher cache retains old icon; uninstalling loses local app data.

IF ANDROID PROJECT IS MISSING
From native/customer or native/captain, run 'npx cap add android' once.
You already created both folders, so do NOT rerun cap add android.

IMPORTANT
- The Android launcher resources go into native/<role>/android/app/src/main/res/mipmap-*/.
- This patch is intentionally safe for your current generated Android folders. Do NOT run 'npx cap add android' again.
- The script is repeatable. It does not overwrite Gradle or google-services.json.
- If the customer/captain apps load the live moveroute.vercel.app website, the eye toggle must be pushed to Vercel before it appears.
- Android Studio's launcher icon cache may need reinstall/launcher refresh.
