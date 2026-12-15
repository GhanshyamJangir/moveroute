MoveRoute combined incremental update

Merged:
1. MoveRoute_UI_Patch_Rapido_Style.zip
2. MoveRoute_Customer_Bottom_Navigation_Location_Fix.zip

Merge precedence: latest Customer Bottom Navigation / Location Fix overrides shared files, especially public/panels/customer.js and public/site.css.

Modified files:
public/site.css
public/lib/account.js
public/lib/rides.js
public/panels/customer.js
public/panels/operations.js

Apply from your MoveRoute project folder in PowerShell:
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Combined_Rapido_UI_and_Customer_Fix.zip" -DestinationPath . -Force

git add public/site.css public/lib/account.js public/lib/rides.js public/panels/customer.js public/panels/operations.js

git commit -m "Improve customer and captain mobile UI and location typing"
git push origin main

No database migration needed for this UI-only update.
