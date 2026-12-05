import type { Metadata, Viewport } from 'next';
import { Inter, Playfair_Display } from 'next/font/google';
import AnalyticsProviderWrapper from '@/components/AnalyticsProviderWrapper';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-inter-var',
});

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-playfair-var',
});

export const viewport: Viewport = {
  themeColor: '#0A0A0F',
  colorScheme: 'dark',
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://speak.sunshade.icu'),
  title: 'Speak for the Dead | SunShade',
  description: 'The human cost of regulatory failure, in real time.',
  openGraph: {
    title: 'Speak for the Dead | SunShade',
    description: 'The human cost of regulatory failure, in real time.',
    url: 'https://speak.sunshade.icu',
    siteName: 'Speak for the Dead',
    images: [{ url: '/og-image.jpg', width: 1200, height: 630 }],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Speak for the Dead | SunShade',
    description: 'The human cost of regulatory failure, in real time.',
    images: ['/og-image.jpg'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${playfair.variable}`}
    >
      <body
        style={{
          backgroundColor: '#0A0A0F',
          fontFamily: 'var(--font-inter-var, Inter, system-ui, sans-serif)',
        }}
      >
        <AnalyticsProviderWrapper>
          {children}
        </AnalyticsProviderWrapper>
      </body>
    </html>
  );
}
