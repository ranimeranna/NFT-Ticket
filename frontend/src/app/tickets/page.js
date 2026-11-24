
"use client";

import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { QRCodeSVG } from "qrcode.react";

import {
  Ticket,
  Wallet,
  CalendarDays,
  QrCode,
  X,
  Copy,
  MapPin,
  LoaderCircle,
  CheckCircle2,
  Tag,
  RefreshCw,
} from "lucide-react";

import {
  connectWallet,
  getReadContract,
  decodeTokenURI,
  entryMessage,
  errMsg,
} from "@/lib/web3";

export default function TicketsPage() {
  const [account, setAccount] = useState("");
  const [tickets, setTickets] = useState([]);
  const [activeTicket, setActiveTicket] = useState(null);

  const [loading, setLoading] = useState(false);
  const [listingId, setListingId] = useState(null);
  const [qrLoading, setQrLoading] = useState(false);

  const [qrTicket, setQrTicket] = useState(null);
  const [message, setMessage] = useState("");
  const [qrError, setQrError] = useState("");

  // Convertit une image IPFS en URL affichable dans le navigateur.
  function getImageUrl(image) {
    if (!image) return "";

    if (image.startsWith("ipfs://")) {
      return image.replace("ipfs://", "https://ipfs.io/ipfs/");
    }

    return image;
  }

  // Charge les billets appartenant au portefeuille connecté.
  async function loadTickets(walletAddress) {
    try {
      setLoading(true);
      setMessage("");

      const contract = await getReadContract();

      const tokenIds = await contract.ticketsOf(walletAddress);
      const listedIds = await contract.listedTickets();

      const listedSet = new Set(
        listedIds.map((id) => id.toString())
      );

      const loadedTickets = [];

      for (const tokenId of tokenIds) {
        try {
          const id = tokenId.toString();

          const [
            uri,
            eventId,
            alreadyUsed,
            owner,
          ] = await Promise.all([
            contract.tokenURI(tokenId),
            contract.eventOfToken(tokenId),
            contract.used(tokenId),
            contract.ownerOf(tokenId),
          ]);

          const event = await contract.ticketEvents(eventId);

          let metadata = {};

          try {
            metadata = decodeTokenURI(uri);
          } catch {
            metadata = {};
          }

          const eventDate = Number(event[5]);

          loadedTickets.push({
            id,
            name: metadata.name || metadata.title || `Billet #${id}`,
            description: metadata.description || "",
            image: getImageUrl(metadata.image),
            eventName: event[0],
            eventDate,
            eventPrice: event[2],
            organizer: event[1],
            owner,
            used: alreadyUsed,
            listed: listedSet.has(id),
          });
        } catch (error) {
          console.error(`Erreur chargement billet ${tokenId}:`, error);
        }
      }

      setTickets(loadedTickets);
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setLoading(false);
    }
  }

  // Connexion au portefeuille.
  async function handleConnect() {
    try {
      setMessage("");

      const { address } = await connectWallet();

      setAccount(address);
      await loadTickets(address);
    } catch (error) {
      setMessage(errMsg(error));
    }
  }

  // Recharge les billets si le compte MetaMask change.
  useEffect(() => {
    if (!window.ethereum) return;

    async function checkAccount() {
      try {
        const accounts = await window.ethereum.request({
          method: "eth_accounts",
        });

        if (accounts.length > 0) {
          setAccount(accounts[0]);
          await loadTickets(accounts[0]);
        }
      } catch (error) {
        setMessage(errMsg(error));
      }
    }

    function handleAccountsChanged(accounts) {
      setQrTicket(null);
      setActiveTicket(null);

      if (!accounts.length) {
        setAccount("");
        setTickets([]);
        return;
      }

      setAccount(accounts[0]);
      loadTickets(accounts[0]);
    }

    checkAccount();

    window.ethereum.on("accountsChanged", handleAccountsChanged);

    return () => {
      window.ethereum.removeListener(
        "accountsChanged",
        handleAccountsChanged
      );
    };
  }, []);

  // Mettre un billet en vente sur le marché secondaire.
  async function handleResale(ticket) {
    const enteredPrice = window.prompt(
      `Prix de revente en ETH pour le billet #${ticket.id}:`,
      ethers.formatEther(ticket.eventPrice)
    );

    if (enteredPrice === null) return;

    try {
      if (!enteredPrice.trim() || Number(enteredPrice) <= 0) {
        throw new Error("Veuillez saisir un prix valide.");
      }

      setListingId(ticket.id);
      setMessage("Confirmez la mise en vente dans MetaMask…");

      const { contract } = await connectWallet();

      const price = ethers.parseEther(enteredPrice);

      const tx = await contract.listForResale(
        ticket.id,
        price
      );

      setMessage("Transaction envoyée. En attente de confirmation…");

      await tx.wait();

      setMessage("Votre billet est maintenant en vente.");

      await loadTickets(account);
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setListingId(null);
    }
  }

  // Annuler une annonce de revente.
  async function handleCancelListing(ticket) {
    try {
      setListingId(ticket.id);
      setMessage("Annulation de la mise en vente…");

      const { contract } = await connectWallet();

      const tx = await contract.cancelListing(ticket.id);

      await tx.wait();

      setMessage("Votre annonce a été annulée.");

      await loadTickets(account);
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setListingId(null);
    }
  }

  // Générer un QR code signé par le propriétaire du NFT.
  async function generateTicketQr(ticket) {
    try {
      setQrLoading(true);
      setQrError("");
      setQrTicket(null);

      const { signer, contract, address } = await connectWallet();

      const currentOwner = await contract.ownerOf(ticket.id);

      if (currentOwner.toLowerCase() !== address.toLowerCase()) {
        throw new Error(
          "Vous ne possédez plus ce billet."
        );
      }

      const alreadyUsed = await contract.used(ticket.id);

      if (alreadyUsed) {
        throw new Error(
          "Ce billet a déjà été utilisé."
        );
      }

      const timestamp = Math.floor(Date.now() / 1000);

      const signature = await signer.signMessage(
        entryMessage(ticket.id, timestamp)
      );

      setQrTicket({
        tokenId: ticket.id,
        timestamp,
        signature,
      });
    } catch (error) {
      setQrError(errMsg(error));
    } finally {
      setQrLoading(false);
    }
  }

  function copyAddress() {
    navigator.clipboard.writeText(account);
    setMessage("Adresse du portefeuille copiée.");
  }

  const validTickets = tickets.filter((ticket) => !ticket.used).length;

  return (
    <>
      {!account ? (
        <section className="wallet-gate">
          <div className="gate-art">
            <Ticket size={58} />
            <span />
          </div>

          <div className="kicker">VOTRE COLLECTION</div>

          <h1>
            Vos billets.
            <br />
            Toujours avec vous.
          </h1>

          <p>
            Connectez votre portefeuille pour afficher vos billets NFT,
            accéder à vos QR codes d'entrée et gérer vos reventes.
          </p>

          <button
            className="primary-btn"
            onClick={handleConnect}
          >
            <Wallet size={17} />
            Connecter mon wallet
          </button>

          {message && (
            <p className="organizer-message">{message}</p>
          )}
        </section>
      ) : (
        <section className="page-section">
          <div className="tickets-head">
            <div>
              <div className="kicker">MA COLLECTION</div>

              <h1>Mes billets</h1>

              <p>
                Retrouvez et gérez tous vos billets NFT.
              </p>
            </div>

            <div className="wallet-chip">
              <span />

              <div>
                <small>WALLET CONNECTÉ</small>
                <strong>
                  {account.slice(0, 6)}...{account.slice(-4)}
                </strong>
              </div>

              <button
                onClick={copyAddress}
                title="Copier l'adresse"
              >
                <Copy size={15} />
              </button>
            </div>
          </div>

          {message && (
            <div className="organizer-message" role="status">
              {message}
            </div>
          )}

          <div className="tickets-summary">
            <div className="stat-card">
              <div><Ticket size={20} /></div>
              <span>TOTAL DES BILLETS</span>
              <strong>{tickets.length}</strong>
              <small>Dans votre portefeuille</small>
            </div>

            <div className="stat-card">
              <div><CheckCircle2 size={20} /></div>
              <span>BILLETS DISPONIBLES</span>
              <strong>{validTickets}</strong>
              <small>Non encore utilisés</small>
            </div>
          </div>

          <div className="tickets-section-heading">
            <div>
              <span className="kicker">VOTRE COLLECTION</span>
              <h2>Vos expériences</h2>
            </div>

            <button
              className="outline-btn"
              onClick={() => loadTickets(account)}
              disabled={loading}
            >
              {loading ? (
                <LoaderCircle size={15} className="spin" />
              ) : (
                <RefreshCw size={15} />
              )}
              Actualiser
            </button>
          </div>

          {loading && tickets.length === 0 ? (
            <div className="tickets-empty">
              <LoaderCircle size={30} className="spin" />
              <p>Chargement de vos billets…</p>
            </div>
          ) : tickets.length === 0 ? (
            <div className="tickets-empty">
              <Ticket size={38} />

              <h3>Votre collection est vide</h3>

              <p>
                Les billets NFT achetés avec ce portefeuille apparaîtront ici.
              </p>

              <a href="/" className="primary-btn">
                Découvrir les événements
              </a>
            </div>
          ) : (
            <div className="ticket-list">
              {tickets.map((ticket) => (
                <article className="owned-ticket" key={ticket.id}>
                  <div className="owned-image">
                    {ticket.image ? (
                      <img
                        src={ticket.image}
                        alt={ticket.name}
                      />
                    ) : (
                      <div className="ticket-image-placeholder">
                        <Ticket size={45} />
                      </div>
                    )}

                    <span>
                      {ticket.used
                        ? "UTILISÉ"
                        : ticket.listed
                        ? "EN VENTE"
                        : "VALIDE"}
                    </span>
                  </div>

                  <div className="owned-info">
                    <span className="token-id">
                      ERC-721 · NFT #{ticket.id}
                    </span>

                    <h2>{ticket.name}</h2>

                    <div className="owned-meta">
                      <span>
                        <CalendarDays size={16} />

                        {new Date(
                          ticket.eventDate * 1000
                        ).toLocaleString("fr-FR")}
                      </span>

                      <span>
                        <Ticket size={16} />
                        {ticket.eventName}
                      </span>
                    </div>

                    {ticket.description && (
                      <p className="ticket-description">
                        {ticket.description}
                      </p>
                    )}

                    <div className="owned-actions">
                      {!ticket.used && !ticket.listed && (
                        <button
                          className="dark-btn"
                          onClick={() => generateTicketQr(ticket)}
                          disabled={qrLoading}
                        >
                          {qrLoading ? (
                            <LoaderCircle
                              size={16}
                              className="spin"
                            />
                          ) : (
                            <QrCode size={16} />
                          )}

                          Afficher le QR
                        </button>
                      )}

                      {!ticket.used && (
                        ticket.listed ? (
                          <button
                            className="outline-btn"
                            onClick={() => handleCancelListing(ticket)}
                            disabled={listingId === ticket.id}
                          >
                            {listingId === ticket.id ? (
                              <LoaderCircle
                                size={15}
                                className="spin"
                              />
                            ) : (
                              <X size={15} />
                            )}
                            Annuler la vente
                          </button>
                        ) : (
                          <button
                            className="outline-btn"
                            onClick={() => handleResale(ticket)}
                            disabled={listingId === ticket.id}
                          >
                            {listingId === ticket.id ? (
                              <LoaderCircle
                                size={15}
                                className="spin"
                              />
                            ) : (
                              <Tag size={15} />
                            )}
                            Mettre en vente
                          </button>
                        )
                      )}

                      <button
                        className="outline-btn"
                        onClick={() => setActiveTicket(ticket)}
                      >
                        Détails
                      </button>
                    </div>
                  </div>

                  <div className="ticket-stub">
                    <small>ENTRÉE</small>

                    <strong>
                      {new Date(
                        ticket.eventDate * 1000
                      ).toLocaleDateString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                      })}
                    </strong>

                    <QrCode size={58} strokeWidth={1.2} />

                    <span>#{ticket.id}</span>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Fenêtre des détails du billet */}
          {activeTicket && (
            <div
              className="modal-backdrop"
              onMouseDown={() => setActiveTicket(null)}
            >
              <div
                className="qr-modal modal-content"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <button
                  className="close-btn"
                  onClick={() => setActiveTicket(null)}
                >
                  <X />
                </button>

                <div className="kicker">DÉTAILS DU BILLET</div>

                <h2>{activeTicket.name}</h2>

                <p>{activeTicket.eventName}</p>

                <div className="ticket-details">
                  <div>
                    <small>IDENTIFIANT NFT</small>
                    <strong>#{activeTicket.id}</strong>
                  </div>

                  <div>
                    <small>DATE DE L'ÉVÉNEMENT</small>
                    <strong>
                      {new Date(
                        activeTicket.eventDate * 1000
                      ).toLocaleString("fr-FR")}
                    </strong>
                  </div>

                  <div>
                    <small>ORGANISATEUR</small>
                    <strong>
                      {activeTicket.organizer.slice(0, 6)}...
                      {activeTicket.organizer.slice(-4)}
                    </strong>
                  </div>

                  <div>
                    <small>STATUT</small>
                    <strong>
                      {activeTicket.used
                        ? "Déjà utilisé"
                        : activeTicket.listed
                        ? "En vente"
                        : "Valide"}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fenêtre du vrai QR signé */}
          {qrTicket && (
            <div
              className="modal-backdrop"
              onMouseDown={() => setQrTicket(null)}
            >
              <div
                className="qr-modal"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <button
                  className="close-btn"
                  onClick={() => setQrTicket(null)}
                >
                  <X />
                </button>

                <div className="live-pill">
                  <span />
                  QR SIGNÉ · VALIDITÉ 2 MINUTES
                </div>

                <div className="real-qr">
                  <QRCodeSVG
                    value={JSON.stringify(qrTicket)}
                    size={230}
                    level="H"
                    includeMargin
                  />
                </div>

                <h2>Votre billet NFT</h2>

                <p>
                  Présentez ce QR code à l'organisateur pour vérifier
                  votre billet et valider votre entrée.
                </p>

                <small>Token #{qrTicket.tokenId}</small>

                <button
                  className="outline-btn qr-refresh"
                  onClick={() => {
                    const ticket = tickets.find(
                      (item) => item.id === qrTicket.tokenId
                    );

                    if (ticket) generateTicketQr(ticket);
                  }}
                  disabled={qrLoading}
                >
                  <RefreshCw size={15} />
                  Générer un nouveau QR
                </button>
              </div>
            </div>
          )}

          {qrError && (
            <div className="organizer-message" role="alert">
              {qrError}
              <button onClick={() => setQrError("")}>
                <X size={14} />
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
