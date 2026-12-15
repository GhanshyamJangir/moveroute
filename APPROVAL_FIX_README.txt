MoveRoute Captain approval button and Check approval flow fix.

Only code file modified:
  public/panels/operations.js

Fixes:
1. Admin Approve picker: delegated submit handler used the outer DIV as event.currentTarget in handleSubmit(), causing new FormData(DIV) to throw before API was called. Approval now uses direct /api/pickers request and handles success/error explicitly.
2. Captain pending approval: Check approval calls /api/session and displays Pending / Approved / Error messages, then refreshes dashboard on approval.

No DB migration required. Does not change registration or document data.

Commands from MoveRoute repo root (PowerShell):
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MoveRoute_Captain_Approval_Check_Fix.zip" -DestinationPath . -Force
git add public/panels/operations.js
git commit -m "Fix Captain approval and approval status check"
git push origin main

After Vercel deployment Ready: click Approve picker in Admin > Pickers, and then Check approval on Captain panel.
