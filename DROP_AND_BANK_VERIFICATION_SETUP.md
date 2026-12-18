# MoveRoute drop completion and bank verification

This update includes the earlier Captain alert and Customer pickup fixes. Extract the ZIP into the Windows Git project that you push to Vercel. Open PowerShell in that project. Use Node.js 24 and make sure your local `.env.local` contains the intended production `DATABASE_URL` before running the migration.

```powershell
& {
    $ErrorActionPreference = "Stop"
    $project = "$env:USERPROFILE\Downloads\moveroute-github-20261214-144311"
    $zip = Get-ChildItem "$env:USERPROFILE\Downloads" -Filter "MoveRoute_Drop_Completion_And_Bank_Verification*.zip" -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $zip) { throw "Download the new MoveRoute ZIP first." }
    Set-Location -LiteralPath $project
    if (-not (Test-Path -LiteralPath ".git")) { throw "Open the MoveRoute Git project folder." }
    Expand-Archive -LiteralPath $zip.FullName -DestinationPath $project -Force

    npm ci
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
    node --env-file-if-exists=.env.local scripts/migrate-drop-and-bank-verification.mjs
    if ($LASTEXITCODE -ne 0) { throw "Database migration failed." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Build failed." }

    $files = @(
        ".env.example"
        "DROP_AND_BANK_VERIFICATION_SETUP.md"
        "app/privacy/page.js"
        "db/drop-and-bank-verification.sql"
        "lib/captain-payouts.js"
        "lib/parcel-api.js"
        "lib/razorpayx-bank-verification.js"
        "lib/ride-api.js"
        "lib/ride-drop-geo.js"
        "public/lib/captain-location.js"
        "public/lib/captain-payouts.js"
        "public/lib/ride-place-picker.js"
        "public/lib/rides.js"
        "public/native-bridge.js"
        "public/ride-approved.css"
        "scripts/database-bootstrap.mjs"
        "scripts/migrate-drop-and-bank-verification.mjs"
        "tests/razorpayx-bank-verification.test.mjs"
        "tests/ride-drop-verification.test.mjs"
    )
    git add -- $files
    if ($LASTEXITCODE -ne 0) { throw "Git staging failed." }
    git commit --only -m "Add drop completion and Captain bank verification" -- $files
    if ($LASTEXITCODE -ne 0) { throw "Git commit failed or this update is already committed." }
    git push origin main
    if ($LASTEXITCODE -ne 0) { throw "Git push failed." }
}
```

## Drop completion

- Within 200 metres of the selected drop pin, the Captain can complete the ride using a GPS fix measured in the last 30 seconds with accuracy of 75 metres or better. The Captain position is checked on the server.
- If the Captain is outside the radius or GPS is unavailable, the Captain can send a completion request. The customer sees Yes or No in the active trip. Yes completes the ride. No or a request left unanswered keeps the ride in progress. A request expires in three minutes. After a No, the Captain can request confirmation again after two minutes, or complete normally on reaching the drop.
- After deploying, reopen both apps and try a near-drop completion, far-drop rejection, and the customer response. A new APK is unnecessary for Capacitor apps already loading the production web panels.

## Enable automatic bank verification

Enable penniless Fund Account Validation on your **RazorpayX Lite** account. RazorpayX documents live-only access and IP allowlisting for the Composite Account Validation API. Confirm that RazorpayX accepts a fixed outbound IP for your deployment before enabling this in production.

In **Vercel → Settings → Environment Variables → Production**, set the following server-only values and redeploy.

| Variable | Value |
|---|---|
| `RAZORPAYX_KEY_ID` | RazorpayX live API key ID |
| `RAZORPAYX_KEY_SECRET` | Its matching RazorpayX key secret |
| `RAZORPAYX_SOURCE_ACCOUNT_NUMBER` | Full source account number configured in RazorpayX for account validation |
| `MOVEROUTE_PAYOUT_DATA_KEY` | Keep the existing MoveRoute encryption key |

After configuration, Captains can choose **Save and verify** for new details or **Verify with bank** for saved details. Names on the bank account and the approved Captain profile must match for automatic approval. A pending request can be rechecked. Main can review accounts with mismatched names or an unsuccessful check. Existing verified accounts retain their verification, and Main can continue processing manual bank transfers.

[RazorpayX Bank Account API](https://razorpay.com/docs/api/x/composite-account-validation/bank-account/)
