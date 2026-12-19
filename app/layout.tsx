import "./globals.css";
export const metadata = { title: "Crisis Manager — Festival Replanner", description: "Two venues close. How much of the festival can you save? KLYMB Vibe Code Hackathon, Problem 3." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
