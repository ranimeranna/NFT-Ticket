
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function Navbar() {
  const pathname = usePathname();

  const [account, setAccount] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!window.ethereum) return;

    // Check whether MetaMask is already connected
    window.ethereum
      .request({ method: "eth_accounts" })
      .then((accounts) => {
        setAccount(accounts[0] || "");
      })
      .catch(console.error);

    // Update the displayed account when it changes
    const handleAccountsChanged = (accounts) => {
      setAccount(accounts[0] || "");
    };

    // Reload when the network changes
    const handleChainChanged = () => {
      window.location.reload();
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);

    return () => {
      window.ethereum.removeListener(
        "accountsChanged",
        handleAccountsChanged
      );
      window.ethereum.removeListener(
        "chainChanged",
        handleChainChanged
      );
    };
  }, []);

  async function connectWallet() {
    if (!window.ethereum) {
      alert("Veuillez installer MetaMask.");
      return;
    }

    try {
      if (account) {
        await window.ethereum.request({
          method: "wallet_requestPermissions",
          params: [{ eth_accounts: {} }],
        });
      } else {
        await window.ethereum.request({
          method: "eth_requestAccounts",
        });
      }

      const accounts = await window.ethereum.request({ method: "eth_accounts" });
      setAccount(accounts[0] || "");
    } catch (error) {
      if (error.code === 4001) {
        return;
      } else {
        console.error("Erreur de connexion MetaMask:", error);
        alert(error.message || "Impossible de changer de portefeuille.");
      }
    }
  }

  const links = [
    { label: "Explorer", href: "/" },
    { label: "Revente", href: "/market" },
    { label: "Mes billets", href: "/tickets" },
    { label: "Organiser", href: "/create" },
    { label: "Chain", href: "/explorer" },
  ];

  function isActive(href) {
    return pathname === href;
  }

  return (
    <header className="topbar">
      <div className="nav-wrap">

        {/* Logo */}
        <Link
          href="/"
          className="logo"
          onClick={() => setMenuOpen(false)}
          aria-label="Billet - Accueil"
        >
          <span className="logo-mark">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-3a3 3 0 0 1 0-6V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z" />
              <path d="M13 4v2" />
              <path d="M13 10v2" />
              <path d="M13 16v2" />
            </svg>
          </span>
          <span>BILLET</span>
          <i>beta</i>
        </Link>

        {/* Navigation links */}
        <nav className={menuOpen ? "nav-links open" : "nav-links"}>
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={isActive(link.href) ? "active" : ""}
              onClick={() => setMenuOpen(false)}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        {/* Wallet and mobile menu */}
        <div className="nav-actions">
          <button
            className={account ? "wallet-btn connected" : "wallet-btn"}
            onClick={connectWallet}
            title={account ? "Changer de portefeuille" : "Connecter MetaMask"}
            aria-label={account ? "Changer de portefeuille" : "Connecter MetaMask"}
          >
            {account ? (
              <span className="wallet-dot" />
            ) : (
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="M3 10h18" />
                <path d="M16 15h2" />
              </svg>
            )}

            <span>
              {account
                ? `${account.slice(0, 6)}...${account.slice(-4)}`
                : "Connecter"}
            </span>
          </button>

          <button
            className="menu-btn"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>

      </div>
    </header>
  );
}
