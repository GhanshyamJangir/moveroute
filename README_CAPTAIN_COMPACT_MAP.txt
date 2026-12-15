MoveRoute Captain compact map update

1. Run all commands from MoveRoute repository root (not native/customer or native/captain).
2. Extract this ZIP into project root with overwrite.
3. Run: node scripts/apply-compact-captain-map.mjs
4. Run: npm run build
5. Stage only these files:
   git add public/lib/rides.js public/lib/captain-idle-map.js public/site.css scripts/apply-compact-captain-map.mjs
   git commit -m "Compact Captain map and hide secondary GPS buzzer controls"
   git push origin main
6. When Vercel is Ready, fully close/reopen the existing Captain app. No APK rebuild for these web-only changes.

Notes:
- Not Google Maps embedded: OpenStreetMap tiles continue, with higher zoom and lighter demand overlay. Google Maps button opens official app/browser.
- Hotspots are drawn only when server has valid historical pickup data.
- Auto-GPS works only while foreground app is active and location permission granted. Users can open 'Location & sound' for a manual retry.
- Browser Web Audio cannot reliably override Silent/DND or play while app is closed. Do not claim otherwise.
- This patch is idempotent and rejects unsupported rides.js versions to avoid overwriting other features.
