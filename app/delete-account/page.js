import Script from 'next/script';

export const metadata={title:'Delete your MoveRoute account'};
export default function DeleteAccount(){
  return <main id="content" className="wrap page">
    <section className="card">
      <p data-legal-back><a href="/">‹ Back to MoveRoute</a></p><h1>Delete your MoveRoute account</h1>
      <p>Request deletion for your Customer or Captain account. MoveRoute reviews requests and checks open trips, payments and balances before closing the account. Transaction records may be retained as described in our privacy policy.</p>
      <p><a href="/customer">Customer sign-in</a> · <a href="/picker">Captain sign-in</a> · <a href="/privacy">Privacy policy</a></p>
      <p id="deletion-status" role="status">Checking your account…</p>
      <form id="account-deletion-form" hidden>
        <label><input type="checkbox" required /> I want to request deletion of my signed-in MoveRoute account.</label>
        <button className="button secondary" type="submit">Submit deletion request</button>
      </form>
      <noscript>Enable JavaScript to submit an account deletion request.</noscript>
    </section>
    <Script src="/account-deletion.js" strategy="afterInteractive" />
    <Script src="/legal-back.js" strategy="afterInteractive" />
  </main>;
}
