# MoveRoute Parcel, Ride and Captain profile update

Apply this ZIP over the deployed Drop Completion and Bank Verification update. Before running the migration, verify that the local project uses the same intended `DATABASE_URL` as Vercel Production.

## Deploy the web update

Save the ZIP in Downloads and run this entire block in PowerShell. It stages only update files and leaves unrelated Android Studio and Gradle changes outside the commit.

```powershell
& {
    $ErrorActionPreference = "Stop"
    $project = "$env:USERPROFILE\Downloads\moveroute-github-20261214-144311"
    $zipFile = Get-ChildItem "$env:USERPROFILE\Downloads" -Filter "MoveRoute_Parcel_Ride_And_Captain_Profile_Update*.zip" -File |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $zipFile) { throw "Download the latest MoveRoute update ZIP first." }
    Set-Location -LiteralPath $project
    if (-not (Test-Path -LiteralPath ".git")) { throw "Open the MoveRoute Git project." }

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead($zipFile.FullName)
    try {
        $files = @($archive.Entries | Where-Object { $_.Name } | ForEach-Object { $_.FullName })
    } finally {
        $archive.Dispose()
    }

    Expand-Archive -LiteralPath $zipFile.FullName -DestinationPath $project -Force
    node --env-file-if-exists=.env.local scripts/migrate-parcel-and-ride-polish.mjs
    if ($LASTEXITCODE -ne 0) { throw "Database migration failed." }

    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Build failed." }

    git add -- $files
    if ($LASTEXITCODE -ne 0) { throw "Git staging failed." }

    git diff --cached --quiet -- $files
    if ($LASTEXITCODE -eq 1) {
        git commit --only -m "Update MoveRoute Parcel, Captain profile and ride alerts" -- $files
        if ($LASTEXITCODE -ne 0) { throw "Git commit failed." }
    } elseif ($LASTEXITCODE -ne 0) { throw "Git diff failed." }

    git push origin main
    if ($LASTEXITCODE -ne 0) { throw "Git push failed." }
}
```

## Rebuild the Captain APK for the Android alert update

Run this block from the same project after applying the ZIP. Keep your existing `native/captain/android/app/google-services.json` for `in.moveroute.captain`. Check that Vercel Production's `FIREBASE_SERVICE_ACCOUNT_JSON` belongs to the same Firebase project. The Customer APK continues to load its updated web screens after deployment.

```powershell
& {
    $ErrorActionPreference = "Stop"
    Set-Location -LiteralPath "$env:USERPROFILE\Downloads\moveroute-github-20261214-144311\native\captain"
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "Captain npm ci failed." }
    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "Captain sync failed." }
    Set-Location android
    .\gradlew.bat :app:assembleDebug
    if ($LASTEXITCODE -ne 0) { throw "Captain APK build failed." }
    Get-Item .\app\build\outputs\apk\debug\app-debug.apk
}
```

Install using the existing signing key if updating a previous installation. Open Captain, allow Android notifications, and switch Online. Press Home and book a test ride from a separate phone. Check that the Incoming rides notification appears. Run once each in general, vibrate and silent mode. Android controls sound and vibration according to the system and channel settings. Notification delivery on an actual phone still needs verification.

## Feature notes

- Bank accounts can be shared across Captain IDs. Each Captain ID still has separate manual verification and payout records.
- Parcel limits are 10 kg for Bike and 30 kg for Auto. The Auto limit is MoveRoute's operating cap. Pack within the selected vehicle's capacity. New Moves assignments use Auto or Truck. Existing other-vehicle assignments can be completed.
- Active deliveries are accessible under Track delivery. Both ride participants can use Help on their active trip to call emergency services, share the existing expiring live-trip link, or alert MoveRoute.
- Maps support dragging with a finger. Google Maps copyright and attribution remain visible.
