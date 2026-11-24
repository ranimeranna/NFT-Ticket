
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ethers } from "ethers";
import {
  Ticket,
  CircleDollarSign,
  CalendarDays,
  Plus,
  ArrowRight,
  QrCode,
  X,
  LoaderCircle,
} from "lucide-react";
import { connectWallet, getReadContract, errMsg } from "@/lib/web3";

export default function OrganizerPage() {
  const [address, setAddress] = useState("");
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [message, setMessage] = useState("");

  const [form, setForm] = useState({
    name: "",
    price: "0.1",
    max: "100",
    date: "",
  });

  async function loadEvents(walletAddress) {
    const contract = await getReadContract();
    const total = Number(await contract.nextEventId());
    const list = [];

    for (let i = 0; i < total; i++) {
      const ev = await contract.ticketEvents(i);

      if (ev[1].toLowerCase() === walletAddress.toLowerCase()) {
        list.push({
          id: i,
          name: ev[0],
          organizer: ev[1],
          price: ev[2],
          max: Number(ev[3]),
          sold: Number(ev[4]),
          date: Number(ev[5]),
        });
      }
    }

    return list.reverse();
  }

  useEffect(() => {
    if (!window.ethereum) return;

    let active = true;
    let requestId = 0;

    async function syncOrganizer(walletAddress) {
      const currentRequestId = ++requestId;
      const currentAddress = walletAddress || "";
      setAddress(currentAddress);
      setEvents([]);
      setMessage("");

      if (!currentAddress) return;

      try {
        const organizerEvents = await loadEvents(currentAddress);
        if (active && currentRequestId === requestId) {
          setEvents(organizerEvents);
        }
      } catch (error) {
        if (active && currentRequestId === requestId) {
          setMessage(errMsg(error));
        }
      }
    }

    window.ethereum
      .request({ method: "eth_accounts" })
      .then((accounts) => syncOrganizer(accounts[0]))
      .catch((error) => {
        if (active) setMessage(errMsg(error));
      });

    const handleAccountsChanged = (accounts) => {
      syncOrganizer(accounts[0]);
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);

    return () => {
      active = false;
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
    };
  }, []);

  async function handleConnect() {
    try {
      setConnecting(true);
      setMessage("");

      const { address: walletAddress } = await connectWallet();
      setAddress(walletAddress);
      setEvents(await loadEvents(walletAddress));
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setConnecting(false);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();

    try {
      if (!address) {
        setMessage("Connectez votre portefeuille avant de créer un événement.");
        return;
      }

      if (!form.name.trim()) {
        setMessage("Veuillez saisir le nom de l'événement.");
        return;
      }

      if (!form.date || new Date(form.date).getTime() <= Date.now()) {
        setMessage("Choisissez une date future.");
        return;
      }

      if (!Number.isFinite(Number(form.max)) || Number(form.max) < 1) {
        setMessage("La capacité doit être au minimum de 1 billet.");
        return;
      }

      const price = ethers.parseEther(form.price);
      const maxTickets = BigInt(form.max);
      const timestamp = Math.floor(new Date(form.date).getTime() / 1000);

      setLoading(true);
      setMessage("Confirmez la transaction dans MetaMask…");

      const { contract, address: organizerAddress } = await connectWallet();
      setAddress(organizerAddress);

      const tx = await contract.createEvent(
        form.name.trim(),
        price,
        maxTickets,
        timestamp
      );

      setMessage("Transaction envoyée. En attente de confirmation…");
      await tx.wait();

      setMessage("Événement créé avec succès !");
      setForm({
        name: "",
        price: "0.1",
        max: "100",
        date: "",
      });

      setShowCreate(false);
      setEvents(await loadEvents(organizerAddress));
    } catch (error) {
      setMessage(errMsg(error));
    } finally {
      setLoading(false);
    }
  }

  const totalSold = events.reduce((sum, ev) => sum + ev.sold, 0);

  const totalRevenue = events.reduce(
    (sum, ev) => sum + ev.price * BigInt(ev.sold),
    0n
  );

  const totalCapacity = events.reduce((sum, ev) => sum + ev.max, 0);

  const activeEvents = events.filter(
    (ev) => ev.date * 1000 > Date.now() && ev.sold < ev.max
  ).length;

  return (
    <section className="page-section">
      <div className="organizer-head">
        <div>
          <div className="kicker">ESPACE ORGANISATEUR</div>
          <h1>Votre espace.</h1>
          <p>Créez vos événements et suivez vos ventes sur la blockchain.</p>
        </div>

        {address ? (
          <button
            className="primary-btn"
            onClick={() => {
              setMessage("");
              setShowCreate(true);
            }}
          >
            <Plus size={17} /> Créer un événement
          </button>
        ) : (
          <button
            className="primary-btn"
            onClick={handleConnect}
            disabled={connecting}
          >
            {connecting ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Plus size={17} />
            )}
            {connecting ? "Connexion…" : "Connecter MetaMask"}
          </button>
        )}
      </div>

      {message && (
        <div className="organizer-message" role="status">
          {message}
        </div>
      )}

      {address && (
        <>
          <div className="wallet-chip organizer-wallet">
            <span />
            <div>
              <small>PORTEFEUILLE CONNECTÉ</small>
              <strong>
                {address.slice(0, 6)}...{address.slice(-4)}
              </strong>
            </div>
          </div>

          <div className="dashboard-stats">
            <article className="stat-card">
              <div><Ticket size={20} /></div>
              <span>BILLETS VENDUS</span>
              <strong>{totalSold.toLocaleString("fr-FR")}</strong>
              <small>Sur vos événements</small>
            </article>

            <article className="stat-card">
              <div><CircleDollarSign size={20} /></div>
              <span>VOLUME DES VENTES</span>
              <strong>{Number(ethers.formatEther(totalRevenue)).toFixed(3)} ETH</strong>
              <small>Calculé à partir des ventes</small>
            </article>

            <article className="stat-card">
              <div><CalendarDays size={20} /></div>
              <span>ÉVÉNEMENTS CRÉÉS</span>
              <strong>{events.length.toString().padStart(2, "0")}</strong>
              <small>Associés à votre portefeuille</small>
            </article>

            <article className="stat-card">
              <div><Ticket size={20} /></div>
              <span>PLACES DISPONIBLES</span>
              <strong>{Math.max(totalCapacity - totalSold, 0)}</strong>
              <small>Capacité restante totale</small>
            </article>
          </div>

          <div className="organizer-events">
            <div className="organizer-events-head">
              <div>
                <span className="kicker">VOTRE ACTIVITÉ</span>
                <h2>Vos événements</h2>
              </div>
              <span className="events-count">
                {events.length} événement(s)
              </span>
            </div>

            {events.length === 0 ? (
              <div className="organizer-empty">
                <div className="empty-icon"><Ticket size={25} /></div>
                <h3>Aucun événement pour le moment</h3>
                <p>
                  Vos événements créés avec ce portefeuille apparaîtront ici.
                </p>
                <button
                  className="primary-btn"
                  onClick={() => setShowCreate(true)}
                >
                  <Plus size={16} /> Créer mon premier événement
                </button>
              </div>
            ) : (
              <div className="organizer-event-list">
                {events.map((ev) => {
                  const ended = ev.date * 1000 <= Date.now();
                  const soldOut = ev.sold >= ev.max;
                  const percentage = ev.max
                    ? Math.min((ev.sold / ev.max) * 100, 100)
                    : 0;

                  return (
                    <article className="organizer-event" key={ev.id}>
                      <div className="organizer-event-main">
                        <div className="event-number">#{ev.id}</div>
                        <div>
                          <h3>{ev.name}</h3>
                          <p>
                            <CalendarDays size={14} />
                            {new Date(ev.date * 1000).toLocaleString("fr-FR")}
                          </p>
                        </div>
                      </div>

                      <div className="organizer-event-sales">
                        <div className="sales-label">
                          <span>Billets vendus</span>
                          <strong>{ev.sold} / {ev.max}</strong>
                        </div>
                        <div className="sales-progress">
                          <span style={{ width: `${percentage}%` }} />
                        </div>
                      </div>

                      <div className="organizer-event-price">
                        <strong>{ethers.formatEther(ev.price)} ETH</strong>
                        <small>Prix par billet</small>
                      </div>

                      <span className={`event-status ${
                        ended ? "ended" : soldOut ? "sold-out" : "upcoming"
                      }`}>
                        {ended ? "Terminé" : soldOut ? "Complet" : "À venir"}
                      </span>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="dashboard-grid">
            <div className="chart-card organizer-info-card">
              <div className="card-title">
                <div>
                  <span>GESTION</span>
                  <h3>Vos événements, vos règles</h3>
                </div>
              </div>
              <p>
                Les événements sont enregistrés sur la blockchain.
                Les ventes et les billets peuvent être consultés depuis
                les autres espaces de la plateforme.
              </p>
            </div>

            <div className="scan-card">
              <div className="scan-icon">
                <QrCode />
              </div>
              <span>CONTRÔLE D'ACCÈS</span>
              <h3>Scanner un billet</h3>
              <p>Accédez à l'espace de vérification des billets.</p>
              <Link href="/scan" className="dark-btn">
                Ouvrir le scanner <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </>
      )}

      {!address && !connecting && (
        <div className="organizer-empty organizer-connect">
          <div className="empty-icon"><Ticket size={25} /></div>
          <h3>Connectez votre portefeuille</h3>
          <p>
            Connectez MetaMask pour consulter vos événements et accéder
            aux outils organisateur.
          </p>
          <button className="primary-btn" onClick={handleConnect}>
            Connecter MetaMask <ArrowRight size={16} />
          </button>
        </div>
      )}

      {showCreate && (
        <div
          className="modal-backdrop"
          onMouseDown={() => !loading && setShowCreate(false)}
        >
          <form
            className="create-modal"
            onSubmit={handleCreate}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="close-btn"
              onClick={() => setShowCreate(false)}
              disabled={loading}
            >
              <X />
            </button>

            <div className="kicker">NOUVEL ÉVÉNEMENT</div>
            <h2>Créez une expérience.</h2>
            <p>
              Les informations de votre événement seront enregistrées
              dans le smart contract.
            </p>

            <label>
              Nom de l'événement
              <input
                required
                value={form.name}
                onChange={(e) =>
                  setForm({ ...form, name: e.target.value })
                }
                placeholder="Ex. Neon Pulse"
              />
            </label>

            <div className="form-row">
              <label>
                Date et heure
                <input
                  required
                  type="datetime-local"
                  value={form.date}
                  onChange={(e) =>
                    setForm({ ...form, date: e.target.value })
                  }
                />
              </label>

              <label>
                Capacité
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={form.max}
                  onChange={(e) =>
                    setForm({ ...form, max: e.target.value })
                  }
                />
              </label>
            </div>

            <label>
              Prix du billet (ETH)
              <input
                required
                type="number"
                min="0"
                step="0.001"
                value={form.price}
                onChange={(e) =>
                  setForm({ ...form, price: e.target.value })
                }
              />
            </label>

            <button className="primary-btn create-submit" type="submit" disabled={loading}>
              {loading ? (
                <>
                  <LoaderCircle size={17} className="spin" />
                  Transaction en cours…
                </>
              ) : (
                <>
                  Créer l'événement <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
