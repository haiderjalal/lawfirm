import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Law Firm Practice Platform',
  description: 'Case, client, hearing, deadline and document management for law firms',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
