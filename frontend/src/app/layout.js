import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata = {
  title: "NFT Ticketing",
  description: "Billetterie NFT avec revente plafonnée",
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-white text-gray-900">
        <Navbar />
        {children}
      </body>
    </html>
  );
}