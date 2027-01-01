import "./globals.css";
import Link from "next/link";
import { Archivo, Sora, JetBrains_Mono } from "next/font/google";

const display = Archivo({ subsets: ["latin"], weight: ["700","800","900"], variable: "--font-display", display: "swap" });
const body = Sora({ subsets: ["latin"], weight: ["400","500","600","700"], variable: "--font-body", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500","700"], variable: "--font-mono", display: "swap" });

export const metadata = { title: "Vermilion — Record once, run forever", description: "Record a workflow once. Run it on autopilot." };

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <head>
      </head>
      <body>
        <div className="wrap">
          <header className="header">
            <Link href="/" className="logo" aria-label="Vermilion home">VERMILION<i /><i /><i /></Link>
            <nav className="nav">
              <Link href="/">Record</Link><Link href="/inbox">Inbox</Link><Link href="/teams">Teams</Link><Link href="/account">Account</Link><Link href="/runs">Runs</Link><Link href="/schedules">Schedules</Link><Link href="/dashboard">Dashboard</Link><Link href="/product">Product</Link>
            </nav>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
