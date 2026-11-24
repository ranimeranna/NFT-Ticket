"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { RefreshCw, Ticket } from "lucide-react";
import { connectWallet, getReadContract, errMsg } from "@/lib/web3";

const eventImages = [
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1591034407491-9ae53007fa95?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1450044804117-534ccd6e6a3a?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1600320844656-a311b0477df0?auto=format&fit=crop&w=1200&q=85",
];

function formatPrice(price) {
  return Number(ethers.formatEther(price)).toLocaleString("fr-FR", {
    maximumFractionDigits: 4,
  });
}

function formatDate(timestamp) {
  return new Date(timestamp * 1000).toLocaleString("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function MarketPage() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState(null);
  const [message, setMessage] = useState("");

  const fetchListings = useCallback(async () => {
    const contract = await getReadContract();
    const tokenIds = await contract.listedTickets();
    const now = Math.floor(Date.now() / 1000);

    const loadedListings = await Promise.all(
      tokenIds.map(async (tokenId) => {
        const [price, eventId, seller, alreadyUsed] = await Promise.all([
          contract.resalePrice(tokenId),
          contract.eventOfToken(tokenId),
          contract.ownerOf(tokenId),
          contract.used(tokenId),
        ]);

        if (price === 0n || alreadyUsed) return null;

        const event = await contract.ticketEvents(eventId);
        const eventDate = Number(event[5]);
        if (eventDate <= now) return null;

        return {
          id: tokenId.toString(),
          price,
          seller,
          eventName: event[0],
          originalPrice: event[2],
          eventDate,
        };
      })
    );

    return loadedListings.filter(Boolean);
  }, []);

  const refreshListings = useCallback(async () => {
    setLoading(true);
    try {
      setListings(await fetchListings());
      setMessage("");
      return true;
    } catch (error) {
      setListings([]);
      setMessage(errMsg(error));
      return false;
    } finally {
      setLoading(false);
    }
  }, [fetchListings]);

  useEffect(() => {
    let active = true;

    fetchListings()
      .then((loadedListings) => {
        if (active) {
          setListings(loadedListings);
          setMessage("");
        }
      })
      .catch((error) => {
        if (active) {
          setListings([]);
          setMessage(errMsg(error));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchListings]);

  async function buyListing(listing) {
    try {
      setBuyingId(listing.id);
      setMessage("Confirmez l'achat dans MetaMask…");

      const { contract, address } = await connectWallet();
      if (listing.seller.toLowerCase() === address.toLowerCase()) {
        throw new Error("Vous ne pouvez pas acheter votre propre annonce.");
      }

      const transaction = await contract.buyResale(listing.id, {
        value: listing.price,
      });

      setMessage("Transaction envoyée. En attente de confirmation…");
      await transaction.wait();

      if (await refreshListings()) {
        setMessage("Billet acheté avec succès. Il apparaît dans Mes billets.");
      }
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setBuyingId(null);
    }
  }

  const orderedListings = useMemo(
    () =>
      [...listings].sort((a, b) =>
        a.price < b.price ? -1 : a.price > b.price ? 1 : 0
      ),
    [listings]
  );

  return (
    <section className="page-section">
      <div className="page-intro market-intro">
        <div>
          <div className="kicker">MARCHÉ SECONDAIRE</div>
          <h1>La revente, au juste prix.</h1>
          <p>
            Achetez des billets revendus par leurs propriétaires. Chaque prix
            est plafonné au prix d’origine de l’événement par le contrat.
          </p>
        </div>
        <div className="market-stat">
          <Ticket size={25} />
          <strong>{listings.length}</strong>
          <span>annonce{listings.length !== 1 ? "s" : ""} disponible{listings.length !== 1 ? "s" : ""}</span>
        </div>
      </div>

      <div className="section-head market-toolbar">
        <div>
          <div className="kicker">BILLETS DISPONIBLES</div>
          <h2>Les annonces en cours</h2>
        </div>
        <button
          type="button"
          className="outline-btn"
          onClick={refreshListings}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? "spin" : ""} />
          Actualiser
        </button>
      </div>

      {message && (
        <p className="status-message" role="status">
          {message}
        </p>
      )}

      {loading ? (
        <div className="empty-state">
          <p>Chargement des annonces…</p>
        </div>
      ) : orderedListings.length === 0 ? (
        <div className="empty-state">
          <Ticket size={32} />
          <h3>Aucune annonce disponible</h3>
          <p>Les billets mis en vente apparaîtront ici.</p>
        </div>
      ) : (
        <div className="resale-list">
          {orderedListings.map((listing, index) => {
            const isBuying = buyingId === listing.id;

            return (
              <article className="resale-card" key={listing.id}>
                <img
                  src={eventImages[index % eventImages.length]}
                  alt=""
                />
                <div className="resale-main">
                  <span className="token-id">BILLET NFT #{listing.id}</span>
                  <h3>{listing.eventName}</h3>
                  <small>{formatDate(listing.eventDate)}</small>
                </div>
                <div className="seller">
                  <small>VENDEUR</small>
                  <strong>
                    {listing.seller.slice(0, 6)}…{listing.seller.slice(-4)}
                  </strong>
                  <span>✓ Propriétaire vérifié</span>
                </div>
                <div className="resale-price">
                  <small>PRIX DE REVENTE</small>
                  <strong>{formatPrice(listing.price)} ETH</strong>
                  <span>
                    Prix initial : {formatPrice(listing.originalPrice)} ETH
                  </span>
                </div>
                <button
                  type="button"
                  className="dark-btn"
                  disabled={isBuying}
                  onClick={() => buyListing(listing)}
                >
                  {isBuying ? "Confirmation…" : "Acheter"}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
