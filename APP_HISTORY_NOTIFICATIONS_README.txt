MoveRoute Customer + Captain: compact history and in-app notifications

This is a PATCH, not the whole project. Existing fares, assignment, OTP, payment and Gmail settings are unchanged.

New features
- Customer Profile and Captain Profile: Rides / Parcel / Moving history in tabs.
  Five entries per page, with Show more. Completed/cancelled records are kept here.
- Rides / Parcel main screens prioritize active bookings; completed bookings are in Profile.
- In-app popups saved to the database for ride and parcel state changes.
  Examples: request offered, Captain accepted, Captain reached pickup,
  ride started, completed, cancelled, parcel assigned/accepted/picked up/in transit/delivered.
  Moving booking creation and status updates also generate alerts.
- Popups are polled while the web app is open/foreground. Undismissed alerts
  remain unread, including if users come back later.
- After a ride completes or a parcel is delivered, both sides can leave 1-5 star ratings.
  The customer rates the Captain; the Captain rates the customer.
  A popup appears upon completion; a Rate button also appears in Profile history
  until the rating is submitted.
- No extra third-party accounts or API keys required for these features.

Setup (in your MoveRoute project root)
1. Extract the ZIP into the repo root, replacing only listed files.
2. Run the additive migration before deployment:
   node --env-file-if-exists=.env.local scripts/migrate-app-experience.mjs
3. Git add exactly the files named in the commands shared in chat; then commit and push.
4. Wait for Vercel Ready and use two devices to test.

Important limitations
- This is a foreground / next-open popup, not a guaranteed Android OS background push notification.
  Page closed, device asleep, or offline: notification will appear when the app is reopened.
  Genuine OS notifications when closed require native app notification infrastructure.
- The ride completion event is Captain-confirmed with collection of payment.
  Destination GPS verification has not been implemented. Rating only unlocks when
  the ride status becomes completed or parcel status becomes delivered.
- No existing records, bookings or ratings are deleted. Historical records before
  this update will appear in Profile, but old milestones do not get retroactive alerts.
