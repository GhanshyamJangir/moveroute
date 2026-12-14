import Script from "next/script";

export const metadata = { title: "MoveRoute | Packers & Movers", description: "Moving estimates, survey requests and pickup tracking." };

export default function Layout({ children }) {
  return <html lang="en-IN">
    <head><link rel="stylesheet" href="/site.css" /></head>
    <body>
      <a className="skip" href="#content">Skip to content</a>
      {children}
      <noscript>MoveRoute needs JavaScript for estimates, registration and tracking.</noscript>
      <Script src="/site.js" strategy="afterInteractive" type="module" />
    </body>
  </html>;
}
