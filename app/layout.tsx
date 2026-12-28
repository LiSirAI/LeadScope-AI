import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LeadScope AI",
  description: "Traffic and conversion intelligence for growing businesses."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
