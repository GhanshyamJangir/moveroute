# Run from MoveRoute repository root. Copies APKs; never changes or rebuilds apps.
$ErrorActionPreference = 'Stop'
if (!(Test-Path '.\native\captain\android')) { throw 'Run this command from the MoveRoute main project folder.' }
New-Item -ItemType Directory -Path '.\releases\android' -Force | Out-Null
$apps = @(
    @{ Name='Captain'; Relative='native\captain\android\app\build\outputs\apk\debug\app-debug.apk' },
    @{ Name='Customer'; Relative='native\customer\android\app\build\outputs\apk\debug\app-debug.apk' }
)
foreach ($app in $apps) {
    $source = $app.Relative
    if (Test-Path $source) {
        $target = ".\releases\android\MoveRoute-$($app.Name).apk"
        Copy-Item $source $target -Force
        Write-Host "Saved $target"
    } else { Write-Warning "$($app.Name) APK not found: $source" }
}
Write-Host 'Do not commit debug APKs or google-services.json to Git.'
