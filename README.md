# OrbitPay402 — Autonomous AI Agent x402 Micropayments on Stellar Testnet

Built for **Stellar Hacks: Full Orbit 2026** (The '26 Mixtape — *Agents got wallets / x402*).

- **Live Interactive Horizon Testnet Verifier:** https://wildanhabibie.github.io/orbitpay402-stellar/
- **Source Code (MIT):** https://github.com/wildanhabibie/orbitpay402-stellar

## What It Does
**OrbitPay402** implements an end-to-end **HTTP `402 Payment Required` (`x402`)** pay-per-call gateway and autonomous AI agent payer settled natively on **Stellar Testnet**:

1. An AI agent calls a metered API endpoint without API keys or subscriptions.
2. The server responds with **`HTTP 402 Payment Required`** and a signed challenge (`payTo`, `amount` in XLM, unique `x402:<nonce>` memo).
3. The autonomous agent wallet signs and submits a real native XLM payment on **Stellar Testnet** (~5s finality).
4. The agent retries with `X-Payment-Tx` and `X-Payment-Memo`; the server verifies settlement directly against **Stellar Horizon Testnet RPC** (`/transactions/:hash` + `/operations`), enforces single-use **replay protection** (`HTTP 409` on reuse), and returns the paid payload.

## Verified Real Stellar Testnet Transactions

- **Merchant Account:** `GD2LFYSKKUJGT2TAKQSRAK47ODWWR7VEFVTOULQHC6ZW3WM4B74YLD7U`
- **AI Agent Account:** `GDWVZC4CDZPOON3O4WW76N2KKF4JRCACJO6RO3WN2VTM6KQAZ3ELYIK5`

| Metered Endpoint | Amount | Memo | Ledger | Stellar Testnet Transaction Hash |
| --- | ---: | --- | ---: | --- |
| `/api/v1/oracle/xlm-signal` | `0.25 XLM` | `x402:aa4d3605274e3236` | `#6453504` | [`b2377eba...eaf20e`](https://stellar.expert/explorer/testnet/tx/b2377eba3c411e4897c3053914a744141c39d2d710ed6e5aad13849686eaf20e) |
| `/api/v1/audit/memo-check` | `0.15 XLM` | `x402:e0011da4ff10bfc9` | `#6453505` | [`e455c4a1...3e67a`](https://stellar.expert/explorer/testnet/tx/e455c4a1bdf91c363e6d6bca4b663130fbc0834d1bf22f497c2316a1a823e67a) |
| `/api/v1/agent/summarize-tx` | `0.10 XLM` | `x402:858e123f14759526` | `#6453506` | [`354fb57c...7bc0b07`](https://stellar.expert/explorer/testnet/tx/354fb57c9e71e8ec9c9e056d5d95089c654711dc24e66834088d1ec477bc0b07) |

## How to Run (Zero Secrets Required)

Requirements: Node.js 20+ (tested on Node.js 22).

```bash
git clone https://github.com/wildanhabibie/orbitpay402-stellar.git
cd orbitpay402-stellar
npm install
npm test
npm run demo:testnet
```

`npm run demo:testnet` funds two fresh Stellar Testnet accounts via Friendbot, runs all 3 `HTTP 402 → XLM Payment → Horizon Verify → HTTP 200` flows live on Stellar Testnet, verifies `HTTP 409` replay blocking, and writes updated receipts to `docs/testnet-receipts.json`.

## License
MIT
