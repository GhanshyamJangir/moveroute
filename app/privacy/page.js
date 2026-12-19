import Script from 'next/script';

export const metadata={title:'MoveRoute Privacy Policy'};
export default function Privacy(){
  const address=process.env.MOVEROUTE_PRIVACY_EMAIL?.trim();
  const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address||'')?address:null;
  return <main id="content" className="wrap page"><article className="card">
    <p data-legal-back><a href="/">‹ Back to MoveRoute</a></p><h1>MoveRoute Privacy Policy</h1>
    <h2>Account and trip information</h2>
    <p>MoveRoute uses account contact details to sign you in, manage rides, deliveries and moves, send updates, and respond to support requests. We use trip addresses, booking and support records to operate these services. Captains provide identity and vehicle documents and camera photos for onboarding and ongoing verification.</p>
    <h2>Location and camera</h2>
    <p>Customers can allow location to pick a pickup point. With permission, the Captain app shares precise location while the Captain is online, including when the app is in the background, to match nearby bookings and show trip progress. Switch Offline to stop Captain location sharing. Camera access is used to take Captain verification photos.</p>
    <h2>Sharing and payments</h2>
    <p>Trip participants receive details needed for the booking, such as pickup, drop-off and trip tracking information. Captains can opt in from their profile to show their onboarding face photo to the customer assigned to their active ride. MoveRoute uses hosting and database providers to run the service, map and routing providers for addresses and routes, Firebase for app notifications, and email providers for account and trip messages. Razorpay processes online payments using checkout details and may open your selected UPI app. MoveRoute keeps order and transaction references and payment status for support, refunds and settlement.</p>
    <p>Captains who request bank withdrawals provide their bank account holder name, account number and IFSC. MoveRoute protects the account number with encryption and gives authorized payout staff access to verify the account and send withdrawals. When you choose automatic verification, MoveRoute shares your name, contact details, account number and IFSC with RazorpayX for that check. MoveRoute retains payout amounts, statuses, masked bank details and bank references for settlement and accounting.</p>
    <h2>Account deletion and retention</h2>
    <p>Use <a href="/delete-account">Delete your MoveRoute account</a> here or in the app profile. MoveRoute checks ongoing bookings, payments and balances before closing your account. Booking or transaction records may be retained where necessary for settlement, refunds, disputes, accounting or legal requirements.</p>
    {email&&<p>For privacy questions, contact <a href={'mailto:'+email}>{email}</a>.</p>}
  </article><Script src="/legal-back.js" strategy="afterInteractive" /></main>;
}
