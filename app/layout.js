import Script from "next/script";

export const metadata = {
  title: "MoveRoute | Customer & Captain",
  description: "Book rides, parcel delivery and moving services with MoveRoute.",
  applicationName: "MoveRoute",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "MoveRoute" },
  formatDetection: { telephone: false },
};

export default function Layout({ children }) {
  return <html lang="en-IN">
    <head>
      <meta name="theme-color" content="#142b43" />
      <link rel="stylesheet" href="/site.css" />
      <link rel="stylesheet" href="/ride-approved.css" />
      {process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY && <meta name="moveroute-maps-embed-key" content={process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY} />}
      {process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY && <meta name="moveroute-maps-js-key" content={process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY} />}
      <link rel="icon" type="image/svg+xml" href="/icons/moveroute.svg" />
      <link rel="apple-touch-icon" href="/icons/moveroute-192.png" />
      <script src="/app-install.js" defer></script>
    </head>
    <body>
      <a className="skip" href="#content">Skip to content</a>
      {children}
      <noscript>MoveRoute needs JavaScript for bookings, account access and tracking.</noscript>
      <Script src="/site.js" strategy="afterInteractive" type="module" />
    <script src="/native-bridge.js" defer></script>
    </body>
  </html>;
}
