MoveRoute Captain UPI ID + QR Profile & Payment

Apply after: MoveRoute_Compact_Ride_Payment_Popups_Update.zip and earlier Profile/History/Rating updates.
This patch includes ONLY 8 new/updated code files + migration + README, not a full replacement project.

WHAT CHANGED
- Captain > Profile > Receive UPI: enter UPI ID, upload PNG/JPEG/WebP QR image (max 1 MB), Save.
- Later UPI ID edits can reuse the existing saved QR; uploading a new QR replaces it.
- Saved QR/UPI ID are private to the authenticated Captain and stored in Neon Postgres.
- Captain finishes ride -> collects fare -> selects UPI -> saved QR popup opens with fare and UPI ID underneath.
- Captain waits for actual credit, closes QR, then taps Payment received. This records payment.
- On payment recorded, Captain's rating popup opens immediately and Customer's existing notification-based rating flow is enabled.
- Cash method still available and uses Payment received directly.
- No automatic payment gateway, bank/UPI transaction verification or automatic QR generation.

POWER SHELL: from the root of your MoveRoute repository
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Captain_UPI_QR_Payment_Rating_Update.zip" -DestinationPath . -Force
node --env-file-if-exists=.env.local scripts/migrate-captain-upi.mjs
git add app/api/captain-upi/route.js db/captain-upi.sql scripts/migrate-captain-upi.mjs public/lib/captain-upi.js public/lib/rides.js public/lib/app-experience.js public/panels/operations.js public/site.css CAPTAIN_UPI_README.txt
git commit -m "Add Captain UPI QR profile and payment rating flow"
git push origin main

Run migration successfully BEFORE deploying. No new environment keys.

SECURITY AND LIMITATIONS
- QR images and UPI IDs are served only to signed-in active Captain accounts.
- They are shown on the Captain's screen for customers to scan. Customer can see them physically.
- Upload actual QR matching UPI ID. An arbitrary image cannot be cryptographically confirmed as a valid payment QR.
- UPI payments and receipt are not automatically verified; Captain explicitly confirms payment after checking their own UPI app/bank.
- Existing flow permits manual Cash and UPI payment recording.
- Code syntax checked but actual Vercel/Neon and two-phone end-to-end test not performed.
