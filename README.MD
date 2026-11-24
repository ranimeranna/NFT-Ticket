# NFT Event Ticketing

A mini marketplace where event tickets are **ERC-721 NFTs**. Tickets can't be forged, and resale is capped on-chain: nobody can resell a ticket for more than its original price.

Built with Solidity (OpenZeppelin), Hardhat, Next.js, Tailwind CSS and ethers.js. It runs locally on a Hardhat blockchain with MetaMask.

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Demo walkthrough](#demo-walkthrough)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Troubleshooting](#troubleshooting)
- [Limits and next steps](#limits-and-next-steps)
- [Optional: deploy to Sepolia](#optional-deploy-to-sepolia)

## Features

| Feature | Description |
|---|---|
| **Create an event** | An organizer sets a name, date, number of tickets and a price in ETH. |
| **Buy a ticket** | The buyer pays with their wallet, an NFT is minted to it, and the ETH goes straight to the organizer. |
| **Capped resale** | Owners list a ticket on the built-in marketplace. The contract rejects any price above the original one. |
| **Entry QR code** | The holder signs a short-lived message with their wallet. The QR code contains that signature. |
| **Entrance scanner** | Checks the signature, the NFT ownership and the event, then marks the ticket as used. |
| **NFT metadata** | `tokenURI` returns JSON built on-chain (name, event, original price, date, used or not). |

## Quick start

**Prerequisites:** [Node.js](https://nodejs.org) 20 or newer, and the [MetaMask](https://metamask.io) browser extension.

### 1. Install

```bash
cd blockchain && npm install
cd ../frontend && npm install
```

### 2. Start the local blockchain (terminal 1)

```bash
cd blockchain
npx hardhat node
```

Leave it running. It prints 20 test accounts with their private keys. These keys are public: use them for this project only, never on a real network.

### 3. Deploy the contract (terminal 2)

```bash
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

This writes the contract address and ABI to `frontend/src/contracts/EventTicket.json`. **Run it again each time you restart `hardhat node`**, because the chain starts from zero.

### 4. Start the app (terminal 3)

```bash
cd frontend
npm run dev
```

Open <http://localhost:3000>.

### 5. Set up MetaMask

1. Add a network manually:
   - Network name: `Hardhat Local`
   - RPC URL: `http://127.0.0.1:8545`
   - Chain ID: `31337`
   - Currency symbol: `ETH`
2. Import three accounts using the private keys from terminal 1: account **#0** (organizer), **#1** (Alice) and **#2** (Bob). Each has 10,000 test ETH.
3. If you restart `hardhat node`: MetaMask → Settings → Advanced → **Clear activity tab data**.

## Demo walkthrough

| Step | Account | Action | Expected result |
|---|---|---|---|
| 1 | #0 Organizer | Create an event: price `0.1` ETH, `5` tickets, a future date. | Event appears on the home page. |
| 2 | #1 Alice | Buy a ticket, then open **My tickets**. | The NFT is in her wallet. |
| 3 | #1 Alice | Try to list it at `0.2` ETH. | Rejected: *Price above original price*. |
| 4 | #1 Alice | List it at `0.08` ETH. | Accepted, the ticket shows in the resale market. |
| 5 | #2 Bob | Buy it on the resale market. | Ownership moves to Bob, Alice receives 0.08 ETH. |
| 6 | #2 Bob | Generate the entry QR code. | A QR code valid for 2 minutes. |
| 7 | #0 Organizer | Open the scanner, enter the event ID, scan or paste the QR content. | Valid ticket. Click **Admit**. |
| 8 | #0 Organizer | Scan the same QR code again. | Rejected: *Ticket already used*. |

## How it works

### The smart contract

`blockchain/contracts/EventTicket.sol` inherits from OpenZeppelin v5 `ERC721` and `ReentrancyGuard`.

| Function | Caller | Purpose |
|---|---|---|
| `createEvent(name, price, maxTickets, date)` | Anyone (becomes the organizer) | Registers an event. |
| `buyTicket(eventId)` | Buyer | Mints a ticket NFT and forwards the payment to the organizer. |
| `listForResale(tokenId, price)` | Ticket owner | Lists a ticket. Reverts if `price` is above the original price. |
| `cancelListing(tokenId)` | Ticket owner | Removes the listing. |
| `buyResale(tokenId)` | Buyer | Pays the seller and transfers the NFT in one transaction. |
| `checkIn(tokenId)` | Event organizer | Marks a ticket as used. |
| `tokenURI(tokenId)` | Anyone | Returns the metadata as a base64 JSON data URI. |

### Why the resale cap lives in `_update`

A standard `transferFrom(from, to, tokenId)` has no price parameter, and payment can happen off-chain, so a contract can't know what a buyer paid. The design therefore works in two parts:

1. **Direct transfers are disabled.** The `_update` hook, which every mint, transfer and burn goes through, reverts unless the contract itself is moving the ticket (a mint, or a transfer made by `buyResale`).
2. **Resale goes through the contract.** `listForResale` enforces `price <= original price`, and `buyResale` handles the payment and the transfer atomically.

### Entry QR code

1. The holder's wallet signs `Ticket entry | token <id> | <timestamp>`. Only the private key holder can produce this signature, and the key never leaves the wallet.
2. The QR code contains `{ tokenId, timestamp, signature }`.
3. The scanner recovers the signer's address from the signature, then checks on-chain that this address owns the token, that the token belongs to the selected event, and that it isn't used yet.
4. The timestamp makes a QR code expire after 2 minutes, so an old screenshot is useless.
5. `checkIn` records the entry on-chain, so one QR code can't be admitted twice.

### Security measures

- `ReentrancyGuard` and the checks-effects-interactions order on every function that sends ETH.
- Event names are validated so they can't break the on-chain JSON (quotes, backslashes and control characters are refused).
- Listings are cleared automatically whenever a ticket changes owner or is checked in.

## Project structure

```
nft-ticketing/
├── blockchain/
│   ├── contracts/EventTicket.sol    Smart contract
│   ├── test/EventTicket.js          Automated tests
│   ├── scripts/deploy.js            Deploys and exports address + ABI to the front-end
│   └── hardhat.config.js
└── frontend/
    └── src/
        ├── app/
        │   ├── page.js              Events and ticket purchase
        │   ├── create/              Create an event (organizer)
        │   ├── tickets/             My tickets, entry QR, resale listing
        │   ├── market/              Capped resale market
        │   └── scan/                Entrance scanner
        ├── lib/web3.js              Wallet connection, contract helpers
        └── contracts/               Generated by the deploy script
```

## Tests

```bash
cd blockchain
npx hardhat test
```

The 7 tests cover minting and payment, wrong price and sold-out events, blocked direct transfers, the resale price cap (refused above, accepted at or below), valid JSON metadata, and organizer-only single check-in.

## Troubleshooting

| Problem | Fix |
|---|---|
| `The "mcopy" instruction is only available for Cancun-compatible VMs` | In `hardhat.config.js`, set `evmVersion: "cancun"` under `solidity.settings`. |
| `Stack too deep` when compiling | Add `viaIR: true` next to the optimizer settings in `hardhat.config.js`. |
| `Module not found: @/contracts/EventTicket.json` | The contract hasn't been deployed yet. Run step 3. |
| `could not decode result data (value="0x")` | `hardhat node` was restarted without redeploying. Run step 3 again and reload the page. |
| `Wrong network` | Switch MetaMask to the `Hardhat Local` network (chain ID 31337). |
| Nonce errors or transactions that don't start | MetaMask → Settings → Advanced → **Clear activity tab data**. |
| Camera scanner doesn't start | Allow camera access for `localhost`, or paste the QR content in the text box instead. |
| `Date must be in the future` | Choose an event date later than now. |

## Limits and next steps

**Known limits**

- Resale outside the contract (selling a whole wallet, or cash on the side) can't be fully prevented. Blocking direct transfers closes the main loophole, not every one.
- A ticket proves wallet ownership, not identity.
- The list helpers (`ticketsOf`, `listedTickets`) loop over all tokens. That is fine here but doesn't scale; a real product would use an indexer such as The Graph.
- Event images are not stored on-chain.

**Possible improvements**

- Organizer royalty on each resale (ERC-2981).
- Images and metadata on IPFS.
- Payment in an ERC-20 test token.
- Seat numbers or ticket categories (ERC-1155 for batches of identical tickets).
- Refunds before the event.

## Optional: deploy to Sepolia

1. `cd blockchain && npm install dotenv`
2. Create `blockchain/.env` with a **dedicated test account** (never your real wallet) and make sure it is listed in `.gitignore`:
   ```
   SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_KEY
   PRIVATE_KEY=0xyour_test_private_key
   ```
3. Get test ETH from a Sepolia faucet.
4. Add a `sepolia` network to `hardhat.config.js`:
   ```js
   require("dotenv").config();
   // inside module.exports:
   networks: {
     sepolia: {
       url: process.env.SEPOLIA_RPC_URL,
       accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [],
     },
   },
   ```
5. Deploy: `npx hardhat run scripts/deploy.js --network sepolia`
6. In `frontend/src/lib/web3.js`, set `EXPECTED_CHAIN_ID = 11155111n` and switch MetaMask to Sepolia.

## License

MIT