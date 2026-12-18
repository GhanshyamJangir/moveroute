# MoveRoute

A Next.js moving website with Customer, Main/Admin, and Picker panels and a shared PostgreSQL database.

| URL | Use |
| --- | --- |
| / | Website and services |
| /customer | Customer registration, sign-in and booking history |
| /estimate | Moving-cost range based on sample rates |
| /survey | Survey request for signed-in customers |
| /track | Booking tracking with booking ID and registered mobile |
| /main | Admin sign-in, enquiries, quotations, picker approvals and assignments |
| /picker | Picker registration, approval status, assigned jobs and updates |

## Set up Neon and the first admin

1. Install Node.js 24 and extract the ZIP. Open PowerShell or VS Code Terminal in the extracted folder that contains `package.json`.
2. Create a database project on [Neon](https://console.neon.tech/). In its **Connect** dialog, copy the pooled PostgreSQL connection string.
3. Run these commands in PowerShell:

   ```powershell
   npm ci
   Copy-Item .env.example .env.local
   notepad .env.local
   ```

4. Replace the placeholder value after `DATABASE_URL=` with the Neon connection string and save.
5. Run `npm run db:setup` before deploying mobile sign-in. For an existing Admin, enter the same email and password and supply the 10-digit mobile number to add to that account. For a new Admin, provide an email, mobile number and a password of at least 10 characters. The password entry is hidden. To test locally, run `npm run dev` and open http://localhost:3000.

The setup command initializes the complete schema on a new database and keeps existing accounts and passwords. For an existing deployment upgrading to account deletion, run `node --env-file-if-exists=.env.local scripts/migrate-account-deletion.mjs` on the deployment database before deploying the code. Account deletion requests appear in Admin → Accounts. Set `MOVEROUTE_PRIVACY_EMAIL` to the monitored public contact for the privacy policy. Mobile numbers must be unique within each role. Keep `.env.local` and database credentials out of GitHub.

## Deploy the website to Vercel

1. Create a GitHub repository, such as `moveroute`. Upload the extracted project files and folders to its root, where `package.json` is. Include `app/`, `lib/`, `public/`, `db/`, and `scripts/`. Omit `.env.local`, `node_modules/`, and `.next/`.
2. In Vercel, choose **Add New → Project**, import the repository and use the **Next.js** preset. The root directory is the folder containing `package.json`.
3. Under **Environment Variables**, add `DATABASE_URL` with the same Neon connection string for **Production**. Select **Deploy**. Open the generated `vercel.app` URL and append `/main`, `/customer`, or `/picker` for the relevant panel.
4. Use one Vercel project for all panels. If you want a different available project subdomain or have an existing domain, configure it in **Project → Settings → Domains**.

Vercel Hobby is for personal and non-commercial use within its limits. The generated `vercel.app` address works for a demo. A custom `.com` or `.in` normally requires paying a registrar. Review the hosting plan before accepting live commercial bookings.

## Register and run one booking

- **Customer** signs up at `/customer` with name, email, mobile and password. They sign in with mobile and password to request a survey and see it under **My bookings**.
- **Picker** signs up at `/picker` with name, email, mobile, service city and password. They sign in with mobile and password. The account stays pending until Admin approves it.
- **Admin** signs in at `/main`, opens **Pickers**, and selects **Approve Picker**. In the booking, Admin confirms the survey, saves a quotation, confirms the move and assigns an approved Picker.
- The assigned Picker advances **Picked Up → In Transit → Delivered**. The customer sees those updates in tracking.

The estimate uses editable sample rates in `public/rates.js` and a manually entered approximate route distance. Registration collects a required email for future notifications. This package does not include automated email delivery, OTP, password resets, or WhatsApp/SMS notifications.
