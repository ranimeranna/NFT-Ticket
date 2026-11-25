import { ethers } from "ethers";
import deployment from "@/contracts/EventTicket.json";

// Explorer reads straight from the node's RPC, so no wallet is needed.
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545";
export const CONTRACT_ADDRESS = deployment.address;

export const iface = new ethers.Interface(deployment.abi);

let _provider;
export function getRpcProvider() {
  if (!_provider) {
    _provider = new ethers.JsonRpcProvider(RPC_URL, undefined, { staticNetwork: false, batchMaxCount: 1 });
  }
  return _provider;
}

export const short = (s, a = 6, b = 4) => (s && s.length > a + b + 3 ? `${s.slice(0, a)}…${s.slice(-b)}` : s || "");

export const fmtEth = (wei) =>
  `${Number(ethers.formatEther(wei ?? 0n)).toLocaleString("en-US", { maximumFractionDigits: 6 })} ETH`;

export const fmtTime = (ts) => new Date(Number(ts) * 1000).toLocaleString();

export function timeAgo(ts) {
  const s = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// Turn raw calldata into { name, args } using the EventTicket ABI.
export function decodeCall(tx) {
  if (!tx.data || tx.data === "0x") return { name: "Transfer", args: null };
  if (!tx.to) return { name: "Contract creation", args: null };
  try {
    const p = iface.parseTransaction({ data: tx.data, value: tx.value });
    if (!p) throw new Error();
    const args = {};
    p.fragment.inputs.forEach((inp, i) => (args[inp.name] = p.args[i]));
    return { name: p.name, args };
  } catch {
    return { name: tx.data.slice(0, 10), args: null };
  }
}

export function decodeLog(log) {
  try {
    const p = iface.parseLog(log);
    if (!p) return null;
    const args = {};
    p.fragment.inputs.forEach((inp, i) => (args[inp.name] = p.args[i]));
    return { name: p.name, args };
  } catch {
    return null;
  }
}

// bigint-safe display of a decoded argument
export function fmtArg(name, v) {
  if (typeof v === "bigint") {
    if (/price/i.test(name)) return fmtEth(v);
    if (name === "date") return fmtTime(v);
    return v.toString();
  }
  return String(v);
}

export async function fetchLatestBlocks(count = 10) {
  const p = getRpcProvider();
  const head = await p.getBlockNumber();
  const nums = [];
  for (let n = head; n >= 0 && nums.length < count; n--) nums.push(n);
  const blocks = await Promise.all(nums.map((n) => p.getBlock(n, true)));
  return { head, blocks: blocks.filter(Boolean) };
}

export function txsFromBlocks(blocks, max = 15) {
  const out = [];
  for (const b of blocks) {
    for (const tx of b.prefetchedTransactions || []) {
      out.push(tx);
      if (out.length >= max) return out;
    }
  }
  return out;
}

export async function fetchContractStats() {
  const p = getRpcProvider();
  const c = new ethers.Contract(CONTRACT_ADDRESS, deployment.abi, p);
  const [events, tickets, listed] = await Promise.all([c.nextEventId(), c.nextTokenId(), c.listedTickets()]);
  return { events: Number(events), tickets: Number(tickets), listed: listed.length };
}

export async function fetchTx(hash) {
  const p = getRpcProvider();
  const [tx, receipt] = await Promise.all([p.getTransaction(hash), p.getTransactionReceipt(hash)]);
  if (!tx) return null;
  const block = tx.blockNumber != null ? await p.getBlock(tx.blockNumber) : null;
  return { tx, receipt, block, call: decodeCall(tx), logs: (receipt?.logs || []).map((l) => ({ log: l, ev: decodeLog(l) })) };
}

export async function fetchBlock(n) {
  return getRpcProvider().getBlock(n, true);
}

export async function fetchAddress(addr) {
  const p = getRpcProvider();
  const c = new ethers.Contract(CONTRACT_ADDRESS, deployment.abi, p);
  const [balance, code, nonce, tickets] = await Promise.all([
    p.getBalance(addr),
    p.getCode(addr),
    p.getTransactionCount(addr),
    c.ticketsOf(addr).catch(() => []),
  ]);
  // Scan recent blocks for txs touching this address (a local node has no indexer).
  const head = await p.getBlockNumber();
  const lo = Math.max(0, head - 300);
  const nums = [];
  for (let n = head; n >= lo; n--) nums.push(n);
  const blocks = await Promise.all(nums.map((n) => p.getBlock(n, true)));
  const a = addr.toLowerCase();
  const txs = [];
  for (const b of blocks) {
    for (const tx of b?.prefetchedTransactions || []) {
      if (tx.from.toLowerCase() === a || tx.to?.toLowerCase() === a) txs.push(tx);
    }
  }
  return { balance, isContract: code !== "0x", nonce, tickets: tickets.map(String), txs: txs.slice(0, 50), scanned: head - lo + 1 };
}

export async function fetchToken(id) {
  const p = getRpcProvider();
  const c = new ethers.Contract(CONTRACT_ADDRESS, deployment.abi, p);
  const owner = await c.ownerOf(id);
  const [eventId, used, resale] = await Promise.all([c.eventOfToken(id), c.used(id), c.resalePrice(id)]);
  const ev = await c.ticketEvents(eventId);
  const [mints, resales, uses] = await Promise.all([
    c.queryFilter(c.filters.TicketPurchased(null, id), 0),
    c.queryFilter(c.filters.TicketResold(id), 0),
    c.queryFilter(c.filters.TicketUsed(id), 0),
  ]);
  const history = [...mints, ...resales, ...uses]
    .sort((x, y) => x.blockNumber - y.blockNumber || x.index - y.index)
    .map((l) => ({ name: l.fragment.name, args: l.args, tx: l.transactionHash, block: l.blockNumber }));
  return {
    id: String(id), owner, eventId: String(eventId), used, resale,
    event: { name: ev[0], organizer: ev[1], price: ev[2], max: ev[3], sold: ev[4], date: ev[5] },
    history,
  };
}

// Figure out what the user typed in the search box.
export function parseQuery(q) {
  const s = q.trim();
  if (/^\d+$/.test(s)) return { type: "block", id: s };
  if (/^0x[0-9a-fA-F]{64}$/.test(s)) return { type: "tx", id: s };
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) return { type: "address", id: ethers.getAddress(s.toLowerCase()) };
  if (/^#\d+$/.test(s)) return { type: "token", id: s.slice(1) };
  return null;
}
