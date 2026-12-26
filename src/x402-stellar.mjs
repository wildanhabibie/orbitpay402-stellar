/**
 * OrbitPay402 — Stellar Testnet x402 Protocol Core
 * Handles HTTP 402 challenge generation, replay-protected Horizon verification,
 * and autonomous agent signing & submission on Stellar Testnet.
 */

import crypto from "node:crypto";
import {
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
  Asset,
} from "@stellar/stellar-sdk";

export const HORIZON_TESTNET_URL =
  process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;

export const ENDPOINT_CATALOG = {
  "/api/v1/oracle/xlm-signal": {
    priceXlm: "0.2500000",
    description: "Real-time XLM/USDC liquidity & spread micro-signal for trading agents",
  },
  "/api/v1/audit/memo-check": {
    priceXlm: "0.1500000",
    description: "Compliance & replay-risk audit for Stellar payment intents",
  },
  "/api/v1/agent/summarize-tx": {
    priceXlm: "0.1000000",
    description: "Human-readable structured breakdown of any Stellar Testnet transaction",
  },
};

export function createChallenge({ endpoint, merchantPublicKey, ttlMs = 300_000 }) {
  const spec = ENDPOINT_CATALOG[endpoint];
  if (!spec) throw new Error(`Unknown metered endpoint: ${endpoint}`);
  const nonce = crypto.randomBytes(8).toString("hex");
  const memo = `x402:${nonce}`;
  return {
    protocol: "x402-stellar-v1",
    network: "testnet",
    endpoint,
    payTo: merchantPublicKey,
    asset: "XLM",
    amount: spec.priceXlm,
    memo,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
  };
}

export async function fundTestnetAccount(publicKey) {
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Friendbot funding failed (${res.status}): ${text}`);
  }
  return res.json();
}

/**
 * Autonomous AI Agent payer: signs and submits a real Stellar Testnet payment
 * matching the HTTP 402 challenge (destination, amount, exact x402:<nonce> memo).
 */
export async function payChallengeOnTestnet({ challenge, agentSecretKey }) {
  const server = new Horizon.Server(HORIZON_TESTNET_URL);
  const agentKeypair = Keypair.fromSecret(agentSecretKey);
  const account = await server.loadAccount(agentKeypair.publicKey());
  const baseFee = await server.fetchBaseFee();

  const tx = new TransactionBuilder(account, {
    fee: String(Math.max(Number(baseFee), 1000)),
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.payment({
        destination: challenge.payTo,
        asset: Asset.native(),
        amount: challenge.amount,
      })
    )
    .addMemo(Memo.text(challenge.memo))
    .setTimeout(60)
    .build();

  tx.sign(agentKeypair);
  const result = await server.submitTransaction(tx);
  return {
    txHash: result.hash,
    ledger: result.ledger,
    payer: agentKeypair.publicKey(),
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${result.hash}`,
  };
}

/**
 * Verifies an x402 payment directly against Stellar Testnet Horizon RPC:
 *  - Transaction exists and succeeded (`successful === true`)
 *  - Memo matches `challenge.memo`
 *  - Payment operation sends >= challenge.amount native XLM to `challenge.payTo`
 */
export async function verifyPaymentOnHorizon({ txHash, expectedPayTo, expectedAmount, expectedMemo }) {
  const txRes = await fetch(`${HORIZON_TESTNET_URL}/transactions/${encodeURIComponent(txHash)}`);
  if (!txRes.ok) {
    return { valid: false, reason: `Horizon transaction lookup failed (HTTP ${txRes.status})` };
  }
  const tx = await txRes.json();
  if (!tx.successful) {
    return { valid: false, reason: "Transaction did not succeed on-chain" };
  }
  if (tx.memo !== expectedMemo) {
    return { valid: false, reason: `Memo mismatch: expected "${expectedMemo}", got "${tx.memo || ""}"` };
  }

  const opsRes = await fetch(`${HORIZON_TESTNET_URL}/transactions/${encodeURIComponent(txHash)}/operations`);
  if (!opsRes.ok) {
    return { valid: false, reason: `Horizon operations lookup failed (HTTP ${opsRes.status})` };
  }
  const opsData = await opsRes.json();
  const records = opsData?._embedded?.records || [];
  const paymentOp = records.find(
    (op) =>
      op.type === "payment" &&
      op.asset_type === "native" &&
      op.to === expectedPayTo &&
      Number(op.amount) >= Number(expectedAmount)
  );

  if (!paymentOp) {
    return {
      valid: false,
      reason: `No matching native XLM payment >= ${expectedAmount} to ${expectedPayTo}`,
    };
  }

  return {
    valid: true,
    txHash: tx.hash,
    ledger: tx.ledger,
    createdAt: tx.created_at,
    payer: paymentOp.from,
    payTo: paymentOp.to,
    amountXlm: paymentOp.amount,
    memo: tx.memo,
    explorerUrl: `https://stellar.expert/explorer/testnet/tx/${tx.hash}`,
  };
}
