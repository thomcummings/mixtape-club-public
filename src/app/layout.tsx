import type { Metadata } from "next";
import { Caveat, Geist, Geist_Mono, Oswald } from "next/font/google";
import "./globals.css";

// Body / UI text.
const geist = Geist({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist",
});

// Numerics, points, countdowns.
const geistMono = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-geist-mono",
});

// Condensed display face — wordmark, headings, big numbers ("analog poster" energy).
const oswald = Oswald({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500", "600", "700"],
  variable: "--font-oswald",
});

// Handwritten marker accent — used sparingly for tape-label "flashes".
const caveat = Caveat({
  subsets: ["latin"],
  display: "swap",
  weight: ["500", "700"],
  variable: "--font-caveat",
});

const fontVariables = `${geist.variable} ${geistMono.variable} ${oswald.variable} ${caveat.variable}`;

export const metadata: Metadata = {
  title: "Mixtape Club",
  description: "Private music league for weekly themed rounds.",
  icons: {
    icon: "/assets/needle-spark-icon.png",
    apple: "/assets/needle-spark-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`h-full ${fontVariables} antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('mixtape-club-theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t;}}catch(e){}})();",
          }}
        />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
