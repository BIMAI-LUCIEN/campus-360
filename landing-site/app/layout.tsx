import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { siteUrl } from "@/lib/site";
import { CookieNotice } from "@/components/cookie-notice";
import { COOKIE_NOTICE_SCRIPT } from "@/lib/cookie-notice";
import "./globals.css";

// Brand fonts (brand book v1), self-hosted: Sora for titles, Inter for text,
// Instrument Serif Italic for the single accent word of a title.
const displayFont = localFont({
  src: [
    { path: "./fonts/sora-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/sora-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/sora-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-display-face",
  display: "swap",
});
const sansFont = localFont({
  src: [
    { path: "./fonts/inter-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/inter-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/inter-latin-600-normal.woff2", weight: "600" },
  ],
  variable: "--font-sans-face",
  display: "swap",
});
const accentFont = localFont({
  src: "./fonts/instrument-serif-latin-400-italic.woff2",
  weight: "400",
  style: "italic",
  variable: "--font-accent-face",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Campus 360 — Trouve ton stage avec l'IA",
    template: "%s · Campus 360",
  },
  description:
    "Matching de stage par IA, CV officiel RH, lettre de motivation, relance à J+7, coach de soutenance et wallet Mobile Money Orange/MTN.",
  keywords: [
    "Stage IA",
    "Trouver un stage",
    "Générateur CV",
    "CV officiel RH",
    "Campus 360",
    "Coach de soutenance",
    "Mobile Money",
    "Orange Money",
    "MTN MoMo",
    "Cameroun",
    "Afrique",
    "Révisions",
  ],
  authors: [{ name: "Campus 360" }],
  creator: "Campus 360",
  publisher: "Campus 360",
  alternates: {
    canonical: "/",
    languages: {
      "fr-FR": "/",
    },
  },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    url: siteUrl,
    siteName: "Campus 360",
    title: "Campus 360 — Trouve ton stage avec l'IA",
    description:
      "L'IA qui trouve les stages adaptés à ta filière, génère ton CV officiel RH et t'aide à préparer ta soutenance.",
    images: [
      {
        url: "/images/og-image.jpg",
        width: 1024,
        height: 1536,
        alt: "Campus 360 — Trouve ton stage avec l'IA",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Campus 360 — Trouve ton stage avec l'IA",
    description:
      "Trouve ton stage, génère ton CV officiel RH et révise tes examens avec l'IA.",
    images: ["/images/og-image.jpg"],
    creator: "@campus360",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  category: "education",
};

// Pages are static and rebuilt at most once a day (the footer shows the current year).
export const revalidate = 86400;

export const viewport: Viewport = {
  themeColor: "#7C3AED",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

// JSON-LD Organization + WebSite + SoftwareApplication
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${siteUrl}/#organization`,
      name: "Campus 360",
      alternateName: "Campus-Bordes",
      url: siteUrl,
      logo: `${siteUrl}/images/logo.png`,
      description:
        "Plateforme de stage et de rédaction académique pour étudiants africains : matching IA, CV officiel RH, suivi des candidatures, coach de soutenance, paiement Mobile Money.",
      sameAs: [
        "https://twitter.com/campus360",
        "https://github.com/BIMAI-LUCIEN/campus-360",
      ],
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer support",
        availableLanguage: ["French", "English"],
        email: "support@campus360b.site",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${siteUrl}/#website`,
      url: siteUrl,
      name: "Campus 360",
      inLanguage: "fr-FR",
      publisher: { "@id": `${siteUrl}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${siteUrl}/catalogue?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "SoftwareApplication",
      name: "Campus 360",
      operatingSystem: "ANDROID, IOS",
      applicationCategory: "EducationalApplication",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "XOF",
      }
    },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" suppressHydrationWarning className={`scroll-smooth ${displayFont.variable} ${sansFont.variable} ${accentFont.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: COOKIE_NOTICE_SCRIPT }} />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/images/icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="application-name" content="Campus 360" />
        <meta name="apple-mobile-web-app-title" content="Campus 360" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="format-detection" content="telephone=no" />
        <meta name="geo.region" content="CM" />
        <meta name="geo.placename" content="Cameroun" />
      </head>
      <body className="font-sans antialiased bg-[var(--color-paper)] text-[var(--color-ink)]">
        <script
          id="ld-json-org"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
        <CookieNotice />
      </body>
    </html>
  );
}
