import "./globals.css";

export const metadata = {
  title: "The voice",
  description: "Voice → Transcribe → Enrich"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body>{children}</body>
    </html>
  );
}

