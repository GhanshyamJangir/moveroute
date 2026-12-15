MoveRoute pending free features update (based on the latest source ZIP supplied by user)

Included
- Customer: schedule a ride 15 minutes to 7 days in advance. Booking has a Scheduled state.
- Scheduled dispatch: when an authenticated Customer/Captain app is active and polling, a due scheduled ride transitions to matching approximately 10 minutes before pickup. There is NO guaranteed background wake-up/scheduler in this update.
- Customer/Captain: SOS alert recorded for active rides, best-effort Admin email and in-app notification; phone emergency dialer opens. This is NOT a monitored emergency dispatch system.
- Private trip-sharing links: 6-hour expiry, token hashed in database, updates from Captain GPS while the Captain app transmits it.
- Admin: ride CSV summary covering last 90 days, subject to actual stored payment data.
- Captain: today’s collected ride earnings (fare minus recorded commission) and completed-ride count prominently at top. Details downloads existing CSV report. All earnings are estimates based on recorded data, not proof of bank settlement.
- No new paid API required, but existing server/database/notification usage may incur costs.

Not completed / limitations
- Native Android screen-off GPS, locked-phone FCM handling and guaranteed Silent/DND sound require APK-native integration and real hardware tests; this ZIP does not add those.
- Full embedded Google Maps SDK, production road-routing/ETA, ride booking from a background scheduler, auto-dispatched emergency services, and automated payment settlement are NOT implemented here.
- Live sharing is GPS polling, not guaranteed continuous background tracking.
- Other previously reported screen, parcel and pricing issues require device/browser testing.

Installation, from project root:
1. Extract ZIP with -Force into exact current source tree. Preserve private .env and installed app data.
2. Run both additive SQL migrations BEFORE deploying:
   node --env-file-if-exists=.env.local scripts/migrate-ride-scheduling.mjs
   node --env-file-if-exists=.env.local scripts/migrate-ride-safety.mjs
3. npm ci; npm run build (Node 24 per package.json).
4. git add only files in this ZIP; commit and push to origin main.
5. Verify scheduled ride, share-link expiry, SOS report and Captain earnings on test accounts in both apps.

Database migration is REQUIRED. No Android APK reinstall for web-only portions.
Do not commit any .env, Android google-services.json or local.properties.
