"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, Box, ArrowRightLeft, Ticket, Wallet, FileCode2, RefreshCw } from "lucide-react";
import {
  CONTRACT_ADDRESS, RPC_URL, short, fmtEth, fmtTime, timeAgo, fmtArg, decodeCall,
  fetchLatestBlocks, txsFromBlocks, fetchContractStats, fetchTx, fetchBlock,
  fetchAddress, fetchToken, parseQuery,
} from "@/lib/explorer";
import { errMsg } from "@/lib/web3";

// ---- hash routing: #/block/5, #/tx/0x…, #/address/0x…, #/token/3 ----
function useRoute() {
  const [route, setRoute] = useState({ type: "home" });
  useEffect(() => {
    const read = () => {
      const [, type, id] = window.location.hash.split("/");
      setRoute(type && id ? { type, id } : { type: "home" });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return route;
}
const go = (type, id) => (window.location.hash = `/${type}/${id}`);

function L({ type, id, children, mono = true }) {
  return (
    <a href={`#/${type}/${id}`} className={`text-[#5b4be0] hover:underline ${mono ? "font-mono" : ""}`}>
      {children ?? short(id)}
    </a>
  );
}

function Card({ title, icon: Icon, children, right }) {
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          {Icon && <Icon size={18} className="text-[#7868ff]" />}
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Rows({ rows }) {
  return (
    <dl className="divide-y divide-black/5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="grid gap-1 py-2.5 sm:grid-cols-[170px_1fr]">
          <dt className="text-gray-500">{k}</dt>
          <dd className="break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Badge({ ok }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ok ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"}`}>
      {ok ? "Success" : "Failed"}
    </span>
  );
}

const Addr = ({ a }) =>
  a ? (
    <span>
      <L type="address" id={a}>{short(a, 8, 6)}</L>
      {a.toLowerCase() === CONTRACT_ADDRESS.toLowerCase() && (
        <span className="ml-1.5 rounded bg-[#7868ff]/15 px-1.5 text-xs text-[#5b4be0]">EventTicket</span>
      )}
    </span>
  ) : (
    <span className="text-gray-400">—</span>
  );

function TxTable({ txs }) {
  if (!txs.length) return <p className="py-6 text-center text-sm text-gray-500">No transactions yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-500">
          <tr><th className="py-2">Tx hash</th><th>Method</th><th>Block</th><th>From</th><th>To</th><th className="text-right">Value</th></tr>
        </thead>
        <tbody className="divide-y divide-black/5">
          {txs.map((tx) => (
            <tr key={tx.hash}>
              <td className="py-2"><L type="tx" id={tx.hash} /></td>
              <td><span className="rounded bg-black/5 px-2 py-0.5 text-xs">{decodeCall(tx).name}</span></td>
              <td><L type="block" id={tx.blockNumber}>{tx.blockNumber}</L></td>
              <td><Addr a={tx.from} /></td>
              <td><Addr a={tx.to} /></td>
              <td className="text-right">{fmtEth(tx.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------- views ----------------
function Home() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    try {
      const [{ head, blocks }, stats] = await Promise.all([fetchLatestBlocks(10), fetchContractStats()]);
      setData({ head, blocks, txs: txsFromBlocks(blocks), stats });
      setErr("");
    } catch (e) {
      setErr(`Cannot reach the node at ${RPC_URL}. Is "npx hardhat node" running? (${errMsg(e)})`);
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);

  if (err) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{err}</p>;
  if (!data) return <p className="py-10 text-center text-gray-500">Loading chain data…</p>;

  const stat = [
    ["Latest block", data.head], ["Events created", data.stats.events],
    ["Tickets minted", data.stats.tickets], ["Listed for resale", data.stats.listed],
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stat.map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-black/10 bg-white p-4">
            <div className="text-xs uppercase text-gray-500">{k}</div>
            <div className="mt-1 text-2xl font-bold">{v}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[2fr_3fr]">
        <Card title="Latest blocks" icon={Box}>
          <ul className="divide-y divide-black/5 text-sm">
            {data.blocks.map((b) => (
              <li key={b.number} className="flex items-center justify-between py-2.5">
                <div>
                  <L type="block" id={b.number}>#{b.number}</L>
                  <div className="text-xs text-gray-500">{timeAgo(b.timestamp)}</div>
                </div>
                <div className="text-right text-xs text-gray-500">
                  {b.length} tx<br />gas {b.gasUsed.toString()}
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Latest transactions" icon={ArrowRightLeft}>
          <TxTable txs={data.txs} />
        </Card>
      </div>
    </div>
  );
}

function BlockView({ id }) {
  const [b, setB] = useState();
  const [err, setErr] = useState("");
  useEffect(() => {
    setB(undefined); setErr("");
    fetchBlock(Number(id)).then((x) => (x ? setB(x) : setErr("Block not found"))).catch((e) => setErr(errMsg(e)));
  }, [id]);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!b) return <p className="text-gray-500">Loading…</p>;
  const n = b.number;
  return (
    <div className="space-y-5">
      <Card title={`Block #${n}`} icon={Box} right={
        <span className="text-sm"><L type="block" id={Math.max(0, n - 1)} mono={false}>← prev</L> · <L type="block" id={n + 1} mono={false}>next →</L></span>
      }>
        <Rows rows={[
          ["Hash", <span key="h" className="font-mono">{b.hash}</span>],
          ["Parent hash", b.parentHash && n > 0 ? <L type="block" id={n - 1}>{b.parentHash}</L> : "—"],
          ["Timestamp", `${fmtTime(b.timestamp)} (${timeAgo(b.timestamp)})`],
          ["Miner", <Addr key="m" a={b.miner} />],
          ["Gas used / limit", `${b.gasUsed.toString()} / ${b.gasLimit.toString()}`],
          ["Base fee", b.baseFeePerGas != null ? `${b.baseFeePerGas.toString()} wei` : "—"],
          ["Transactions", b.length],
        ]} />
      </Card>
      <Card title="Transactions"><TxTable txs={b.prefetchedTransactions || []} /></Card>
    </div>
  );
}

function TxView({ id }) {
  const [d, setD] = useState();
  const [err, setErr] = useState("");
  useEffect(() => {
    setD(undefined); setErr("");
    fetchTx(id).then((x) => (x ? setD(x) : setErr("Transaction not found"))).catch((e) => setErr(errMsg(e)));
  }, [id]);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!d) return <p className="text-gray-500">Loading…</p>;
  const { tx, receipt, block, call, logs } = d;
  const fee = receipt ? receipt.gasUsed * receipt.gasPrice : null;
  return (
    <div className="space-y-5">
      <Card title="Transaction" icon={ArrowRightLeft}>
        <Rows rows={[
          ["Hash", <span key="h" className="font-mono">{tx.hash}</span>],
          ["Status", receipt ? <Badge ok={receipt.status === 1} /> : "Pending"],
          ["Block", tx.blockNumber != null ? <L type="block" id={tx.blockNumber}>{tx.blockNumber}</L> : "Pending"],
          ["Timestamp", block ? `${fmtTime(block.timestamp)} (${timeAgo(block.timestamp)})` : "—"],
          ["From", <Addr key="f" a={tx.from} />],
          ["To", <Addr key="t" a={tx.to ?? receipt?.contractAddress} />],
          ["Value", fmtEth(tx.value)],
          ["Fee", fee != null ? fmtEth(fee) : "—"],
          ["Gas used / limit", `${receipt?.gasUsed ?? "—"} / ${tx.gasLimit}`],
          ["Nonce", tx.nonce],
        ]} />
      </Card>
      <Card title={`Method: ${call.name}`} icon={FileCode2}>
        {call.args && Object.keys(call.args).length ? (
          <Rows rows={Object.entries(call.args).map(([k, v]) => [k, fmtArg(k, v)])} />
        ) : (
          <p className="text-sm text-gray-500">No decoded arguments.</p>
        )}
      </Card>
      <Card title={`Event logs (${logs.length})`}>
        {logs.length === 0 && <p className="text-sm text-gray-500">No logs emitted.</p>}
        <div className="space-y-3">
          {logs.map(({ log, ev }) => (
            <div key={log.index} className="rounded-xl bg-black/[0.03] p-3 text-sm">
              <div className="font-semibold">{ev ? ev.name : "Unknown event"} <span className="font-normal text-gray-500">· log #{log.index}</span></div>
              {ev ? (
                <Rows rows={Object.entries(ev.args).map(([k, v]) => [
                  k,
                  /tokenId/.test(k) ? <L key={k} type="token" id={v.toString()}>#{v.toString()}</L>
                    : typeof v === "string" && v.startsWith("0x") ? <Addr key={k} a={v} /> : fmtArg(k, v),
                ])} />
              ) : (
                <p className="break-all font-mono text-xs text-gray-500">{log.topics.join(" ")}</p>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function AddressView({ id }) {
  const [d, setD] = useState();
  const [err, setErr] = useState("");
  useEffect(() => {
    setD(undefined); setErr("");
    fetchAddress(id).then(setD).catch((e) => setErr(errMsg(e)));
  }, [id]);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!d) return <p className="text-gray-500">Loading…</p>;
  return (
    <div className="space-y-5">
      <Card title={d.isContract ? "Contract" : "Account"} icon={d.isContract ? FileCode2 : Wallet}>
        <Rows rows={[
          ["Address", <span key="a" className="font-mono">{id}</span>],
          ["Balance", fmtEth(d.balance)],
          ["Nonce", d.nonce],
          ["Tickets owned", d.tickets.length
            ? d.tickets.map((t) => <span key={t} className="mr-2"><L type="token" id={t}>#{t}</L></span>)
            : "None"],
        ]} />
      </Card>
      <Card title="Transactions">
        <TxTable txs={d.txs} />
        <p className="mt-2 text-xs text-gray-500">Scanned the last {d.scanned} blocks (local node, no indexer).</p>
      </Card>
    </div>
  );
}

function TokenView({ id }) {
  const [d, setD] = useState();
  const [err, setErr] = useState("");
  useEffect(() => {
    setD(undefined); setErr("");
    fetchToken(id).then(setD).catch(() => setErr(`Ticket #${id} does not exist`));
  }, [id]);
  if (err) return <p className="text-red-600">{err}</p>;
  if (!d) return <p className="text-gray-500">Loading…</p>;
  return (
    <div className="space-y-5">
      <Card title={`Ticket #${d.id}`} icon={Ticket}>
        <Rows rows={[
          ["Event", `${d.event.name} (event #${d.eventId})`],
          ["Event date", fmtTime(d.event.date)],
          ["Organizer", <Addr key="o" a={d.event.organizer} />],
          ["Owner", <Addr key="w" a={d.owner} />],
          ["Face value", fmtEth(d.event.price)],
          ["Supply", `${d.event.sold} / ${d.event.max} sold`],
          ["Status", d.used ? "Used" : "Valid"],
          ["Resale listing", d.resale > 0n ? fmtEth(d.resale) : "Not listed"],
        ]} />
      </Card>
      <Card title="Ticket history">
        <ul className="divide-y divide-black/5 text-sm">
          {d.history.map((h, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="font-medium">{h.name}</span>
              <span className="text-gray-600">
                {h.name === "TicketPurchased" && <>buyer <Addr a={h.args.buyer} /></>}
                {h.name === "TicketResold" && <><Addr a={h.args.from} /> → <Addr a={h.args.to} /> for {fmtEth(h.args.price)}</>}
              </span>
              <span><L type="tx" id={h.tx} /> · block {h.block}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// ---------------- page ----------------
export default function ExplorerPage() {
  const route = useRoute();
  const [q, setQ] = useState("");
  const [bad, setBad] = useState(false);

  function submit(e) {
    e.preventDefault();
    const r = parseQuery(q);
    setBad(!r);
    if (r) go(r.type, r.id);
  }

  const view = {
    home: <Home />,
    block: <BlockView id={route.id} />,
    tx: <TxView id={route.id} />,
    address: <AddressView id={route.id} />,
    token: <TokenView id={route.id} />,
  }[route.type] || <p className="text-gray-500">Unknown page.</p>;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[Space_Grotesk] text-3xl font-bold">Chain Explorer</h1>
          <p className="text-sm text-gray-500">
            Contract <a href="#/address/" onClick={(e) => { e.preventDefault(); go("address", CONTRACT_ADDRESS); }} className="font-mono text-[#5b4be0] hover:underline">{short(CONTRACT_ADDRESS, 8, 6)}</a> · RPC {RPC_URL}
          </p>
        </div>
        {route.type !== "home" && (
          <a href="#" className="flex items-center gap-1 text-sm text-[#5b4be0] hover:underline"><RefreshCw size={14} /> Back to overview</a>
        )}
      </div>

      <form onSubmit={submit}>
        <div className="flex items-center gap-2 rounded-2xl border border-black/10 bg-white px-4 py-2.5 shadow-sm">
          <Search size={18} className="text-gray-400" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setBad(false); }}
            placeholder="Search by block number, tx hash, address, or #ticketId"
            className="w-full bg-transparent text-sm outline-none"
          />
          <button className="rounded-xl bg-[#101013] px-4 py-1.5 text-sm text-white">Search</button>
        </div>
        {bad && <p className="mt-1 text-sm text-red-600">Not a valid block number, hash, address, or #ticketId.</p>}
      </form>

      {view}
    </main>
  );
}
