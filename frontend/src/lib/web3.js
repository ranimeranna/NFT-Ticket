import { ethers } from "ethers";
import deployment from "@/contracts/EventTicket.json";

// Hardhat local = 31337n. Pour Sepolia : 11155111n
export const EXPECTED_CHAIN_ID = 31337n;

// Le texte exact que le détenteur du billet signe pour prouver qu'il possède le wallet
export const entryMessage = (tokenId, ts) => `Ticket entry | token ${tokenId} | ${ts}`;

async function getProvider() {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new Error("Please install MetaMask");
  }
  const provider = new ethers.BrowserProvider(window.ethereum);
  const { chainId } = await provider.getNetwork();
  if (chainId !== EXPECTED_CHAIN_ID) {
    throw new Error(`Wrong network: switch MetaMask to chain ${EXPECTED_CHAIN_ID} (Hardhat Local)`);
  }
  return provider;
}

// Contrat avec signataire (pour les transactions)
export async function connectWallet() {
  const provider = await getProvider();
  await provider.send("eth_requestAccounts", []);
  const signer = await provider.getSigner();
  const contract = new ethers.Contract(deployment.address, deployment.abi, signer);
  return { provider, signer, contract, address: await signer.getAddress() };
}

// Contrat en lecture seule (aucune popup de signature)
export async function getReadContract() {
  const provider = await getProvider();
  return new ethers.Contract(deployment.address, deployment.abi, provider);
}

// tokenURI (data:application/json;base64,...) -> objet JS, avec gestion des accents (UTF-8)
export function decodeTokenURI(uri) {
  const b64 = uri.split(",")[1];
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Extrait un message d'erreur lisible (raison du revert Solidity si possible)
export function errMsg(e) {
  if (e?.code === "ACTION_REJECTED") return "Transaction rejected in the wallet";
  const raw =
    e?.reason ||
    e?.info?.error?.data?.message ||
    e?.info?.error?.message ||
    e?.shortMessage ||
    e?.message ||
    String(e);
  const m = /reason string '([^']+)'/.exec(raw);
  return m ? m[1] : raw;
}