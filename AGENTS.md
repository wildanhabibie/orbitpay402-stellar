# AGENTS.md — OrbitPay402 (Stellar Hacks: Full Orbit 2026)

## How to Run (1 Command)

Requirements: Node.js 20+ (tested on Node.js 22). No API keys or secrets required.

```bash
npm install
npm test
npm run demo:testnet
```

### What `npm run demo:testnet` Does
1. Generates fresh Merchant and Autonomous AI Agent Stellar Testnet keypairs.
2. Funds both live via Stellar Testnet Friendbot (`https://friendbot.stellar.org`).
3. Starts the OrbitPay402 HTTP 402 server locally.
4. Calls all 3 metered AI endpoints (`/api/v1/oracle/xlm-signal`, `/api/v1/audit/memo-check`, `/api/v1/agent/summarize-tx`):
   - Receives `HTTP 402 Payment Required` with an `x402:<nonce>` memo challenge.
   - Signs and submits a real native XLM payment on Stellar Testnet.
   - Retries with `X-Payment-Tx` and `X-Payment-Memo`; server verifies directly against `https://horizon-testnet.stellar.org` and returns `HTTP 200`.
5. Attempts to replay the first `txHash` and confirms `HTTP 409 Conflict`.
6. Writes the verified on-chain receipts to `docs/testnet-receipts.json`.

### Start Standalone Metered Server
```bash
npm start
# Listening on http://localhost:4020
```
