
"use client";

import { useEffect, useRef, useState } from "react";
import { ethers } from "ethers";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  LoaderCircle,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import { connectWallet, entryMessage, errMsg } from "@/lib/web3";

export default function ScanPage() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const busyRef = useRef(false);

  const [address, setAddress] = useState("");
  const [rawQr, setRawQr] = useState("");
  const [cameraActive, setCameraActive] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  async function connectOrganizer() {
    try {
      setMessage("");
      const { address: walletAddress } = await connectWallet();
      setAddress(walletAddress);
    } catch (error) {
      setMessage(errMsg(error));
    }
  }

  async function validateTicket(rawValue) {
    if (busyRef.current) return;

    busyRef.current = true;
    setChecking(true);
    setResult(null);
    setMessage("");

    try {
      let payload;

      try {
        payload = JSON.parse(rawValue);
      } catch {
        throw new Error("QR invalide : données JSON illisibles.");
      }

      const { tokenId, timestamp, signature } = payload;

      if (
        tokenId === undefined ||
        timestamp === undefined ||
        typeof signature !== "string"
      ) {
        throw new Error("QR invalide : informations du billet manquantes.");
      }

      const id = BigInt(tokenId);
      const ts = Number(timestamp);

      if (!Number.isSafeInteger(ts)) {
        throw new Error("Horodatage invalide.");
      }

      if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 120) {
        throw new Error("QR expiré. Demandez au participant de renouveler son code.");
      }

      const { contract, address: organizerAddress } = await connectWallet();

      setAddress(organizerAddress);

      const currentOwner = await contract.ownerOf(id);
      const recoveredAddress = ethers.verifyMessage(
        entryMessage(id.toString(), ts),
        signature
      );

      if (recoveredAddress.toLowerCase() !== currentOwner.toLowerCase()) {
        throw new Error("Signature invalide : le QR ne correspond pas au propriétaire actuel.");
      }

      const eventId = await contract.eventOfToken(id);
      const event = await contract.ticketEvents(eventId);

      if (event[1].toLowerCase() !== organizerAddress.toLowerCase()) {
        throw new Error("Ce portefeuille n'est pas l'organisateur de cet événement.");
      }

      const alreadyUsed = await contract.used(id);

      if (alreadyUsed) {
        throw new Error("Ce billet a déjà été utilisé.");
      }

      setMessage("Billet authentifié. Confirmez son entrée dans MetaMask…");

      const tx = await contract.checkIn(id);
      await tx.wait();

      setResult({
        valid: true,
        tokenId: id.toString(),
        eventName: event[0],
        owner: currentOwner,
      });

      setMessage("Entrée validée avec succès.");
      setRawQr("");
    } catch (error) {
      setResult({
        valid: false,
        error: errMsg(error),
      });
      setMessage(errMsg(error));
    } finally {
      setChecking(false);
      busyRef.current = false;
    }
  }

  async function startCamera() {
    try {
      setMessage("");
      setResult(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("La caméra n'est pas disponible dans ce navigateur.");
      }

      if (!("BarcodeDetector" in window)) {
        throw new Error(
          "La lecture QR native n'est pas prise en charge par ce navigateur. Utilisez la saisie manuelle."
        );
      }

      const detector = new window.BarcodeDetector({
        formats: ["qr_code"],
      });

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });

      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      setCameraActive(true);

      timerRef.current = window.setInterval(async () => {
        if (!videoRef.current || busyRef.current) return;

        try {
          const codes = await detector.detect(videoRef.current);

          if (codes.length > 0 && codes[0].rawValue) {
            stopCamera();
            await validateTicket(codes[0].rawValue);
          }
        } catch {
          // Ignore les images momentanément illisibles.
        }
      }, 500);
    } catch (error) {
      setMessage(errMsg(error));
      stopCamera();
    }
  }

  function stopCamera() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraActive(false);
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <section className="page-section scanner-page">
      <div className="scanner-heading">
        <div className="kicker">CONTRÔLE D'ACCÈS · BILLET NFT</div>
        <h1>Vérifiez chaque entrée.</h1>
        <p>
          Scannez le QR dynamique du participant pour vérifier
          l'authenticité et enregistrer son entrée sur la blockchain.
        </p>
      </div>

      {!address ? (
        <div className="scanner-connect">
          <ShieldCheck size={34} />
          <h2>Accès organisateur</h2>
          <p>
            Connectez le portefeuille de l'organisateur de l'événement
            pour commencer les vérifications.
          </p>
          <button className="primary-btn" onClick={connectOrganizer}>
            Connecter MetaMask
          </button>
        </div>
      ) : (
        <div className="scanner-layout">
          <div className="scanner-panel">
            <div className="scanner-panel-head">
              <div>
                <span className="kicker">LECTURE DU BILLET</span>
                <h2>Scanner un QR code</h2>
              </div>
              <span className="scanner-live">
                <i /> ORGANISATEUR CONNECTÉ
              </span>
            </div>

            <div className="scanner-camera">
              <video
                ref={videoRef}
                muted
                playsInline
                className={cameraActive ? "camera-video active" : "camera-video"}
              />

              {!cameraActive && (
                <div className="camera-placeholder">
                  <Camera size={42} />
                  <strong>Caméra inactive</strong>
                  <span>Activez la caméra pour lire un billet.</span>
                </div>
              )}

              {cameraActive && <div className="scanner-frame" />}
            </div>

            <div className="scanner-actions">
              {!cameraActive ? (
                <button className="primary-btn" onClick={startCamera}>
                  <Camera size={17} /> Activer la caméra
                </button>
              ) : (
                <button className="outline-btn" onClick={stopCamera}>
                  <CameraOff size={17} /> Arrêter la caméra
                </button>
              )}
            </div>

            <div className="scanner-divider">
              <span>OU SAISIE MANUELLE</span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                stopCamera();
                validateTicket(rawQr);
              }}
              className="manual-qr-form"
            >
              <label htmlFor="qr-payload">Contenu du QR code</label>
              <textarea
                id="qr-payload"
                value={rawQr}
                onChange={(e) => setRawQr(e.target.value)}
                placeholder='{"tokenId":"1","timestamp":...,"signature":"0x..."}'
                rows={4}
              />
              <button
                className="dark-btn"
                type="submit"
                disabled={!rawQr.trim() || checking}
              >
                Vérifier le billet
              </button>
            </form>
          </div>

          <aside className="scanner-side">
            <div className="scanner-security">
              <ShieldCheck size={25} />
              <h3>Vérification on-chain</h3>
              <p>
                Chaque billet est vérifié à partir de sa signature,
                de son propriétaire et de son statut sur la blockchain.
              </p>
              <ul>
                <li><CheckCircle2 size={15} /> Signature cryptographique</li>
                <li><CheckCircle2 size={15} /> Propriétaire du NFT</li>
                <li><CheckCircle2 size={15} /> Organisateur autorisé</li>
                <li><CheckCircle2 size={15} /> Billet non utilisé</li>
              </ul>
            </div>

            {result && (
              <div className={result.valid ? "scan-result success" : "scan-result error"}>
                {result.valid ? (
                  <>
                    <CheckCircle2 size={28} />
                    <span>ENTRÉE AUTORISÉE</span>
                    <h3>Billet valide</h3>
                    <p>{result.eventName}</p>
                    <small>Token #{result.tokenId}</small>
                  </>
                ) : (
                  <>
                    <XCircle size={28} />
                    <span>ENTRÉE REFUSÉE</span>
                    <h3>Billet non valide</h3>
                    <p>{result.error}</p>
                  </>
                )}
              </div>
            )}

            {checking && (
              <div className="scanner-waiting">
                <LoaderCircle className="spin" size={20} />
                Vérification en cours…
              </div>
            )}

            {message && !result && (
              <div className="organizer-message">{message}</div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
