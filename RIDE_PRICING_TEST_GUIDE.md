# MoveRoute Passenger Ride Pricing + Cancellation + Private Test Update

This ZIP is an **additive patch** on top of `MoveRoute_Passenger_Rides_Auto_Assign_Update.zip`.
Do not replace the full project. Existing parcel and moving modules are not changed.

## What's included
- Bike / Auto / Cab *minimum fare* controls plus existing base fare, included km and extra km charges.
- Recommended starting settings (illustrative test values, NOT confirmed official state fares):
  | Type | Base | Minimum fare | Per started extra km |
  | Bike | Rs 35 | Rs 45 | Rs 10 |
  | Auto | Rs 55 | Rs 69 | Rs 14 |
  | Cab | Rs 90 | Rs 110 | Rs 20 |
  Starting included distance is **3 km** for a new installation. Existing saved value (e.g. 2 km) remains untouched by the migration: set it to 3 manually in Admin > Rides > Pricing & Dispatch.
- Ride fare formula: `max(vehicle minimum, vehicle base + ceil(max(0, distance - included_km))*vehicle extra/km)`.
- No routing API: distance is still customer-entered, so all displayed fares are estimates.
- Cancellation policy, editable by Admin: searching/offered free; accepted within 120 seconds free; afterwards provisional fee = min(10% of fare, Rs 100). No payment is automatically charged. Admin may waive the provisional fee for valid reasons.
- Accepted/arrived Captain can cancel with reason; request goes back into auto-dispatch queue, and previous captain won't receive the same offer again.
- Private test allowlist for customer mobile numbers.
- Pure test suite for fare, cancellations, nearby driver ranking, busy driver exclusion, and search-radius filtering.

## How to install (VS Code PowerShell at repo root)
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Ride_Pricing_Cancellation_Test_Update.zip" -DestinationPath . -Force
node --env-file-if-exists=.env.local scripts/migrate-rides.mjs
node --test tests/ride-policy.test.mjs
node --check lib/ride-api.js
node --check public/lib/rides.js
git add db/ride-system.sql lib/ride-api.js lib/ride-policy.js public/lib/rides.js tests/ride-policy.test.mjs RIDE_PRICING_TEST_GUIDE.md
git commit -m "Add ride minimum fares cancellation rules and private test safeguards"
git push origin main
```

## Private device test: DO NOT enable for the general public
1. Add **RIDE_TEST_PHONE_ALLOWLIST** = comma-separated 10-digit *test customer account numbers* (no spaces), e.g. `9000000001,9000000002` (placeholders only, do not use these as actual numbers).
2. After deployment, set **RIDE_BOOKING_ENABLED=true** in the Vercel test environment, **only if** private safety/compliance review permits the test. Save and redeploy. Keep the allowlist set. Without it, `true` enables bookings for EVERY eligible customer.
3. Prefer a dedicated staging deployment and test accounts. Production should stay `RIDE_BOOKING_ENABLED=false` until licensing and safety readiness are confirmed.
4. Make sure **DATABASE_URL** and **PARCEL_CODE_SECRET** are configured. Never share these or Gmail App Password.

## Real phone test sequence (two Android phones + admin laptop)
Before beginning, use test accounts and obtain test participants' consent for device GPS. Do not use a real paying passenger.

| # | Device / role | Action | Expected result |
|---|---|---|---|
| 1 | Admin laptop `/main` | Open Rides > Pricing & Dispatch | Bike/Auto/Cab minimum fares and cancellation limits shown |
| 2 | Admin laptop | Set included km=3, max search=10km, response timeout=45sec; Save | Saved settings appear after refresh |
| 3 | Captain phone `/picker` | Sign in with approved **matching vehicle type** and documents | Captain profile is active |
| 4 | Captain phone | Tap Go Online and Share my GPS; keep panel foreground | GPS updates; nearby search eligible |
| 5 | Customer phone `/customer` | Sign in with allowlisted test account; allow precise GPS | Ride booking form available |
| 6 | Customer phone | Select same vehicle, capture GPS, enter pickup/drop and distance, request | Ride ID, estimated fare and private pickup code shown |
| 7 | Captain phone | Wait up to ~10 sec polling, then Accept before timeout | Ride status becomes accepted |
| 8 | Captain phone | Mark arrived; Customer reveals code only after arrival | Captain can enter 6-digit code |
| 9 | Captain phone | Enter wrong code, then correct code | Wrong blocked; correct starts in_progress |
| 10 | Captain phone | Complete ride | Customer and Admin see completed; commission recorded |
| 11 | Customer phone | Rate Captain | Review saved |
| 12 | Repeat with second ride | Customer cancel before Captain accepts | Free, status cancelled |
| 13 | Repeat with third ride | Accept, cancel within 120 seconds | Free, status cancelled |
| 14 | Repeat with fourth ride | Accept, wait beyond 120 seconds, customer cancels | Provisional 10% fee, max Rs 100; no automatic collection |
| 15 | Admin laptop | On cancelled order, click Waive cancellation fee | Fee becomes 0, status waived |
| 16 | Repeat with two approved Captains | First Captain accepts then cancels with a reason | Request returns to searching, next eligible Captain gets offer |
| 17 | Repeat with two Captains | First Captain declines / ignores timeout | Next candidate offered when one of the panels polls |
| 18 | Captain phone | Go offline or stop sharing GPS | Future rides should not offer to stale/offline Captain |

**Known limits**: matching uses GPS straight-line distance (not road ETA). Auto-dispatch depends on foreground client polling, not a continuously running background server. GPS and ride notifications do not work reliably if mobile apps are closed. No payment collection, refund processing, or automated payout integration. The cancellation fee is a *provisional record*, not a charge. No live-device end-to-end test has been performed by the assistant.

## Fare / compliance review required before public launch
The Motor Vehicle Aggregator Guidelines 2025 and Rajasthan Motor Vehicles Aggregator Scheme Rules 2025 discuss state-notified vehicle fares, minimum distance, cancellation limits, and driver revenue share. These code defaults are product test values, not proof of regulatory compliance. Local authorities or legal counsel should confirm permitted bike-taxi category, fare tables, licensing, insurance, KYC, SOS, and passenger safety before public operation.
