import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sentiment Video Cutter for n8n',
  description: 'API and UI to generate sentiment-based video cuts for n8n workflows.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Helvetica Neue, Arial' }}>
        <main style={{ maxWidth: 960, margin: '0 auto', padding: 24 }}>{children}</main>
      </body>
    </html>
  );
}
