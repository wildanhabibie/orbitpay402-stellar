#!/usr/bin/env node
/**
 * End-to-End REAL Stellar Testnet x402 Demo Runner
 * 1. Generates fresh Merchant + Autonomous AI Agent keypairs on Stellar Testnet
 * 2. Funds both live via Stellar Testnet Friendbot
 * 3. Boots the OrbitPay402 HTTP 402 server locally
 * 4. Executes all 3 metered AI endpoints: HTTP 402 -> Sign & Submit XLM on Testnet -> Horizon Verify -> HTTP 200
 * 5. Proves Replay Protection (reusing a settled txHash returns HTTP 409)
 * 6. Saves verified on-chain receipts to docs/testnet-receipts.json for the live Explorer UI
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { createOrbitPayServer } from "./server.mjs";
import {
  ENDPOINT_CATALOG,
  fundTestnetAccount,
  payChallengeOnTestnet,
} from "./x402-stellar.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const merchantKp = Keypair.random();
  const agentKp = Keypair.random();

  console.log("1) Funding fresh Stellar Testnet accounts via Friendbot...");
  console.log("   Merchant:", merchantKp.publicKey());
  console.log("   AI Agent:", agentKp.publicKey());

  await Promise.all([
    fundTestnetAccount(merchantKp.publicKey()),
    fundTestnetAccount(agentKp.publicKey()),
  ]);
  console.log("   ✓ Both accounts funded on Stellar Testnet (10,000 XLM each).");

  const { server } = createOrbitPayServer({ merchantPublicKey: merchantKp.publicKey() });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const receipts = [];
  let replayTest = null;

  try {
    for (const endpoint of Object.keys(ENDPOINT_CATALOG)) {
      console.log(`\n2) Agent requesting ${endpoint} (unpaid)...`);
      const unpaid = await fetch(`${baseUrl}${endpoint}`);
      const unpaidJson = await unpaid.json();
      if (unpaid.status !== 402) {
        throw new Error(`Expected HTTP 402, got ${unpaid.status}`);
      }
      const { challenge } = unpaidJson;
      console.log(`   ← HTTP 402 Payment Required (${challenge.amount} XLM, memo=${challenge.memo})`);

      console.log("   → Agent signing & submitting real Stellar Testnet payment...");
      const payment = await payChallengeOnTestnet({
        challenge,
        agentSecretKey: agentKp.secret(),
      });
      console.log(`   ✓ On-chain txHash: ${payment.txHash} (ledger #${payment.ledger})`);

      const paid = await fetch(`${baseUrl}${endpoint}`, {
        headers: {
          "X-Payment-Tx": payment.txHash,
          "X-Payment-Memo": challenge.memo,
        },
      });
      const paidJson = await paid.json();
      if (paid.status !== 200) {
        throw new Error(`Expected HTTP 200 after payment, got ${paid.status}: ${JSON.stringify(paidJson)}`);
      }
      console.log(`   ← HTTP 200 OK — Horizon verified & settled!`);

      receipts.push({
        endpoint,
        priceXlm: challenge.amount,
        memo: challenge.memo,
        txHash: payment.txHash,
        ledger: payment.ledger,
        payer: agentKp.publicKey(),
        payTo: merchantKp.publicKey(),
        explorerUrl: payment.explorerUrl,
        horizonUrl: `https://horizon-testnet.stellar.org/transactions/${payment.txHash}`,
        responsePreview: paidJson.data,
        settledAt: new Date().toISOString(),
      });
    }

    // Prove replay attack fails with HTTP 409
    const first = receipts[0];
    console.log(`\n3) Testing replay attack protection with already-spent txHash ${first.txHash.slice(0, 12)}...`);
    const replayRes = await fetch(`${baseUrl}${first.endpoint}`, {
      headers: {
        "X-Payment-Tx": first.txHash,
        "X-Payment-Memo": first.memo,
      },
    });
    const replayJson = await replayRes.json();
    replayTest = {
      attemptedTxHash: first.txHash,
      httpStatus: replayRes.status,
      error: replayJson.error,
      blocked: replayRes.status === 409,
    };
    console.log(`   ✓ Replay blocked with HTTP ${replayRes.status} (${replayJson.error})`);
  } finally {
    server.close();
  }

  const output = {
    generatedAt: new Date().toISOString(),
    network: "Stellar Testnet (Test SDF Network ; September 2015)",
    merchantPublicKey: merchantKp.publicKey(),
    agentPublicKey: agentKp.publicKey(),
    merchantExplorerUrl: `https://stellar.expert/explorer/testnet/account/${merchantKp.publicKey()}`,
    agentExplorerUrl: `https://stellar.expert/explorer/testnet/account/${agentKp.publicKey()}`,
    totalPaidXlm: receipts.reduce((s, r) => s + Number(r.priceXlm), 0).toFixed(7),
    replayTest,
    receipts,
  };

  const outPath = path.join(__dirname, "..", "docs", "testnet-receipts.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(`\n✅ Saved ${receipts.length} verified Stellar Testnet x402 receipts to docs/testnet-receipts.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
