import Script from "next/script";

// Google Tag Manager container for flippingsmiles.com. GA4 (and any other
// tags) are configured inside GTM, not in this code. Loaded only in
// production builds, so local development doesn't show up as traffic.
export const GTM_ID = "GTM-NXFMKSXD";
const ENABLED = process.env.NODE_ENV === "production";

export function GoogleTagManagerScript() {
  if (!ENABLED) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
    </Script>
  );
}

// For visitors with JavaScript turned off; goes first inside <body>.
export function GoogleTagManagerNoScript() {
  if (!ENABLED) return null;
  return (
    <noscript>
      <iframe
        src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
        height="0"
        width="0"
        style={{ display: "none", visibility: "hidden" }}
      />
    </noscript>
  );
}
