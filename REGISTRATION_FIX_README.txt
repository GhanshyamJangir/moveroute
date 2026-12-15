MoveRoute Captain Picker registration SQL fix

Only lib/portal-api.js was modified.
Fixed the picker-register INSERT: column count 21, values 21, placeholders $1 through $19, matching 19 supplied parameters.
Previously one extra placeholder ($20) caused the SQL statement to fail with a database error.
No database migration needed. Existing accounts/documents and all other panels are unchanged.

Deploy from your project root:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Picker_Registration_SQL_Fix.zip" -DestinationPath . -Force
git add lib/portal-api.js
git commit -m "Fix Captain registration SQL parameter count"
git push origin main

After Vercel deployment Ready, repeat registration.
If error persists, inspect Vercel Function Logs for /api/picker-register and share ERROR CODE only (not secrets or personal documents).
