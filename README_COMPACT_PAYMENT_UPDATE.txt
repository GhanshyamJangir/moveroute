MoveRoute: Compact UI, two-stage ride completion/payment, auto-dismiss notifications

Only changed files. Apply this AFTER the previous MoveRoute Ride Cancel + No Coordinates Fix update and the earlier History/Notifications/Rating migration.

Changes:
- Captain's Complete ride button now marks the trip completed; a separate Cash/Direct UPI payment collection form appears afterwards.
- Both parties' ride rating is available only after Captain confirms payment collected.
- Customer's drop-location confirmation button removed; no manually-entered GPS coordinates needed.
- Milestone popup notifications have no OK button, auto-dismiss after 5 seconds, and dismiss on an outside tap.
- Rating popup remains interactive until submitted or closed.
- Customer/Captain ride screens use a more compact mobile layout.

No new database migration needed, provided previous ride payment and app-experience migrations succeeded.
Existing Gmail email, dispatch, cancellation, login, and payment collection recording retained.
No automatic UPI processing/verification; Captain manually confirms payment received.
Drop GPS verification is not used in this requested flow: completion is explicitly Captain-confirmed.

PowerShell, from your project root:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Compact_Ride_Payment_Popups_Update.zip" -DestinationPath . -Force
git add lib/ride-api.js lib/app-experience-api.js public/lib/rides.js public/lib/app-experience.js public/site.css
git commit -m "Simplify ride completion payment and auto dismiss notifications"
git push origin main

Please verify on two actual phones: Captain completes ride; payment form then appears; rating only after payment is confirmed; customer receives and dismisses event popup automatically. Browser sound and background push limitations remain.
