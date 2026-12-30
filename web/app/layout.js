import "./globals.css";
import Link from "next/link";

export const metadata = { title: "Vermilion — Record once, run forever", description: "Record a workflow once. Run it on autopilot." };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@125,900&family=Sora:wght@500;600&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <div className="wrap">
          <header className="header">
            <Link href="/" className="logo" aria-label="Vermilion home">VERMILION<i /><i /><i /></Link>
            <nav className="nav">
              <Link href="/">Record</Link><Link href="/inbox">Inbox</Link><Link href="/teams">Teams</Link><Link href="/account">Account</Link><Link href="/runs">Runs</Link><Link href="/schedules">Schedules</Link><Link href="/dashboard">Dashboard</Link>
            </nav>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
