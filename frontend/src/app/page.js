
"use client";

import { useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import { connectWallet, getReadContract, errMsg } from "@/lib/web3";

const eventImages = [
  "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1591034407491-9ae53007fa95?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1450044804117-534ccd6e6a3a?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1600320844656-a311b0477df0?auto=format&fit=crop&w=1200&q=85",
];

function getDate(timestamp) {
  const date = new Date(timestamp * 1000);

  if (Number.isNaN(date.getTime())) {
    return { day: "--", month: "---", full: "Date non disponible" };
  }

  return {
    day: date.toLocaleDateString("fr-FR", { day: "2-digit" }),
    month: date.toLocaleDateString("fr-FR", { month: "short" }).toUpperCase(),
    full: date.toLocaleString("fr-FR", {
      dateStyle: "long",
      timeStyle: "short",
    }),
  };
}

function formatPrice(price) {
  return Number(ethers.formatEther(price)).toFixed(3);
}

export default function Home() {
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState(null);

  async function load() {
    try {
      setLoading(true);

      const contract = await getReadContract();
      const nextId = Number(await contract.nextEventId());

      const eventList = [];

      for (let i = 0; i < nextId; i++) {
        const ev = await contract.ticketEvents(i);

        eventList.push({
          id: i,
          name: ev[0],
          price: ev[2],
          max: Number(ev[3]),
          sold: Number(ev[4]),
          date: Number(ev[5]),
        });
      }

      setEvents(eventList);
    } catch (error) {
      setMsg(errMsg(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function buy(event) {
    try {
      setBuyingId(event.id);
      setMsg("Confirmez la transaction dans MetaMask...");

      const { contract } = await connectWallet();

      const transaction = await contract.buyTicket(event.id, {
        value: event.price,
      });

      setMsg("Transaction en cours de confirmation...");

      await transaction.wait();

      setMsg("Billet acheté avec succès ! Retrouvez-le dans Mes billets.");

      await load();
    } catch (error) {
      setMsg(errMsg(error));
    } finally {
      setBuyingId(null);
    }
  }

  const filteredEvents = useMemo(() => {
    return events.filter((event) =>
      event.name.toLowerCase().includes(search.toLowerCase())
    );
  }, [events, search]);

  const availableTickets = events.reduce(
    (total, event) => total + Math.max(0, event.max - event.sold),
    0
  );

  return (
    <>
      {/* HERO */}
      <section className="hero">
        <div className="shape shape-one" />
        <div className="shape shape-two" />

        <div className="hero-inner">
          <div className="hero-copy">
            <div className="eyebrow">
              <span>✦</span> LA BILLETTERIE QUI VOUS APPARTIENT
            </div>

            <h1>
              DES MOMENTS
              <br />
              <span>IN-OUBLIABLES.</span>
            </h1>

            <p>
              Découvrez des événements uniques. Achetez, collectionnez
              et revendez vos billets en toute confiance, grâce à la blockchain.
            </p>

            <div className="hero-actions">
              <a className="primary-btn" href="#events">
                Explorer les événements <span>→</span>
              </a>

              <a className="text-btn" href="/market">
                Voir le marché secondaire
              </a>
            </div>

            <div className="trust-row">
              <div>
                <strong>{events.length}</strong>
                <span>Événements</span>
              </div>

              <div>
                <strong>{availableTickets}</strong>
                <span>Places disponibles</span>
              </div>

              <div>
                <strong>{events.reduce((sum, ev) => sum + ev.sold, 0)}</strong>
                <span>Billets vendus</span>
              </div>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-photo">
              <img
                src={eventImages[0]}
                alt="Illustration d'un concert"
              />

              <div className="photo-label">
                <span>VOTRE PROCHAINE EXPÉRIENCE</span>
                <strong>LIVE THE MOMENT</strong>
              </div>
            </div>

            <div className="floating-ticket">
              <div className="ticket-date">
                <strong>01</strong>
                <span>NFT</span>
              </div>

              <div>
                <span>BILLET NUMÉRIQUE</span>
                <strong>UNIQUE & SÉCURISÉ</strong>
                <small>Authentifié sur blockchain</small>
              </div>

              <span className="ticket-symbol">▦</span>
            </div>

            <div className="verified-pill">
              <span>✓</span> Vérifié on-chain
            </div>
          </div>
        </div>
      </section>

      {/* EVENTS */}
      <section className="events-section" id="events">
        <div className="section-head">
          <div>
            <div className="kicker">À L'AFFICHE</div>
            <h2>Votre prochaine histoire commence ici.</h2>
          </div>

          <div className="search-box">
            <span>⌕</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un événement..."
            />
          </div>
        </div>

        <div className="filter-row">
          <button className="active" type="button">
            Tous les événements
          </button>
        </div>

        {msg && (
          <p className="status-message" role="status">
            {msg}
          </p>
        )}

        {loading ? (
          <div className="empty-state">
            <p>Chargement des événements...</p>
          </div>
        ) : filteredEvents.length > 0 ? (
          <div className="event-grid">
            {filteredEvents.map((event, index) => {
              const date = getDate(event.date);
              const ended = event.date * 1000 < Date.now();
              const soldOut = event.sold >= event.max;
              const isBuying = buyingId === event.id;

              return (
                <article className="event-card" key={event.id}>
                  <div className="event-image">
                    <img
                      src={eventImages[index % eventImages.length]}
                      alt="Illustration d'événement"
                    />

                    <span className="category-badge">
                      ÉVÉNEMENT NFT
                    </span>

                    <div
                      className="date-block"
                      style={{
                        background: ["#ff4fa3", "#7567ff", "#fd7e32", "#18b890"][
                          index % 4
                        ],
                      }}
                    >
                      <strong>{date.day}</strong>
                      <span>{date.month}</span>
                    </div>
                  </div>

                  <div className="event-info">
                    <div className="event-meta">
                      <span>◷ {date.full}</span>
                      <span>
                        ♧ {event.sold}/{event.max} billets vendus
                      </span>
                    </div>

                    <h3>{event.name}</h3>

                    <div className="card-bottom">
                      <div>
                        <small>PRIX DU BILLET</small>
                        <strong>{formatPrice(event.price)} ETH</strong>
                      </div>

                      <button
                        type="button"
                        className="dark-btn"
                        disabled={ended || soldOut || isBuying}
                        onClick={() => buy(event)}
                      >
                        {isBuying
                          ? "Confirmation..."
                          : ended
                            ? "Terminé"
                            : soldOut
                              ? "Complet"
                              : "Acheter →"}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state">
            <div style={{ fontSize: "30px" }}>⌕</div>
            <h3>
              {events.length === 0
                ? "Aucun événement disponible"
                : "Aucun événement trouvé"}
            </h3>
            <p>
              {events.length === 0
                ? "Les événements créés apparaîtront ici."
                : "Essayez un autre nom d'événement."}
            </p>
          </div>
        )}
      </section>

      {/* WHY BILLET */}
      <section className="promise-section">
        <div className="promise-copy">
          <div className="kicker light">POURQUOI BILLET ?</div>

          <h2>
            Le billet évolue.
            <br />
            L'expérience reste.
          </h2>

          <p>
            Sous le capot, la blockchain protège chaque transaction.
            Pour vous, c'est simplement fluide, sécurisé et instantané.
          </p>
        </div>

        <div className="promise-grid">
          <article className="feature-card">
            <div className="feature-top">
              <span>◇</span>
              <i>01</i>
            </div>
            <h3>Infalsifiable</h3>
            <p>
              Chaque billet est un NFT unique, impossible à copier ou dupliquer.
            </p>
          </article>

          <article className="feature-card">
            <div className="feature-top">
              <span>◎</span>
              <i>02</i>
            </div>
            <h3>Revente équitable</h3>
            <p>
              Le marché secondaire facilite la revente des billets entre utilisateurs.
            </p>
          </article>

          <article className="feature-card">
            <div className="feature-top">
              <span>↗</span>
              <i>03</i>
            </div>
            <h3>Instantané</h3>
            <p>
              Votre billet est disponible après confirmation de la transaction.
            </p>
          </article>
        </div>
      </section>
    </>
  );
}
