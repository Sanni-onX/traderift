import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(
    'https://traderift-battleground.sanni-onx.chatgpt.site',
  ),
  openGraph: {
    title: 'TradeRift | The Battleground',
    description: 'Price decides the victor. Command your legion.',
    images: ['/og.png'],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TradeRift | The Battleground',
    description: 'Price decides the victor. Command your legion.',
    images: ['/og.png'],
  },
  title: 'TradeRift | The Battleground',
  description:
    'Longs and shorts collide. Command your legion in a price-driven trading arena.',
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="dark">{children}</body>
    </html>
  );
}
