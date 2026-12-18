# MoveRoute Captain wallet and bank payouts

## Deployment

1. Extract this update over the latest MoveRoute project folder. Run the commands from that folder in PowerShell with Node.js 24.
2. Add `MOVEROUTE_PAYOUT_DATA_KEY` to Vercel Production and keep a secure backup of its value. Generate the value once with the following command. The key encrypts Captain account numbers. Keep the same key across deployments that use the same database.

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Run the migration with the intended database's `DATABASE_URL` available locally through `.env.local` or the shell environment. Keep the existing Razorpay key ID, key secret and webhook secret in Vercel for Pay Dues.

   ```powershell
   npm ci
   node --env-file-if-exists=.env.local scripts/migrate-captain-payouts.mjs
   npm run build
   git add -- .env.example CAPTAIN_PAYOUTS_SETUP.md app/privacy/page.js db/captain-payouts.sql lib/captain-payouts.js lib/captain-operations.js lib/portal-api.js lib/ride-settlement.js public/lib/captain-payouts.js public/lib/captain-operations.js public/panels/operations.js public/ride-approved.css scripts/database-bootstrap.mjs scripts/migrate-captain-payouts.mjs
   git commit -m "Add Captain wallet bank payouts"
   git push
   ```

4. After Vercel deploys, open **Main → Payouts** and save your bank label and account's last four digits. This identifies the bank used for manual transfers. Keep the settlement bank used by Razorpay Payment Gateway configured in Razorpay.

## Captain

**Profile → Wallet & dues** shows the ledger balance with its sign. Positive is net credit, negative is due to MoveRoute. Pay Dues uses the existing online checkout. A successful payment confirmed by the server credits the corresponding dues once. Cash ride and parcel commission, pass deductions and payment refunds affect the running balance.

**Withdraw to bank** shows available, pending settlement and reserved amounts. Add your own bank account and wait for Main verification. Request a withdrawal up to the available amount. One withdrawal can be open at a time. You can cancel while it awaits approval. The payout status and transfer reference appear in withdrawal history.

## Main

- Under **Captain bank verification**, reveal the submitted details, verify the beneficiary through your bank, and mark the bank verified. Updates to a Captain’s bank details require a fresh verification.
- Under **Reconcile online earnings**, match the Razorpay payment or customer-wallet funding to your records and confirm the funds reached the Main bank. Record the bank settlement reference to release the corresponding earnings for withdrawal. Wallet-funded earnings require reconciliation against the related settled top-up funds.
- Under **Withdrawal requests**, approve the request, reveal the destination, and send the exact approved amount from the recorded Main bank using your bank's transfer interface. Check the bank for an existing transfer before sending. After bank confirmation, enter the exact amount and UTR to record the payout. This posts the wallet debit once. The approval screen authorizes work in MoveRoute. Transfer execution is manual.
- Reject an unsubmitted payout to release the reserved amount. For money returned by the bank after payment, record the return reference and reason to credit the wallet again.
- **Online dues payments** shows captured Razorpay dues and any refunds. Actual settlement timing and deposits are available in Razorpay and your bank.

Test the flow with a test database and Razorpay Test Mode before processing live money. The update changes server and web code. The installed apps that load the production web panels get the updated screens after a deploy and app reopen.
