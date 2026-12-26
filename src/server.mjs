#!/usr/bin/env node
/**
 * OrbitPay402 Metered AI Tool Server
 * Returns HTTP 402 Payment Required with a Stellar Testnet x402 challenge,
 * verifies payment on-chain via Stellar Horizon RPC, enforces single-use replay
 * protection, and serves paid AI tool payloads.
 */

import http from "node:http";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import {
  ENDPOINT_CATALOG,
  createChallenge,
  verifyPaymentOnHorizon,
} from "./x402-stellar.mjs";

export function createOrbitPayServer({ merchantPublicKey, verifier = verifyPaymentOnHorizon } = {}) {
  const merchant = merchantPublicKey || process.env.MERCHANT_PUBLIC_KEY || Keypair.random().publicKey();
  const activeChallenges = new Map(); // memo -> challenge
  const spentTxHashes = new Set(); // replay protection

  function sendJson(res, status, body, extraHeaders = {}) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      ...extraHeaders,
    });
    res.end(JSON.stringify(body, null, 2));
  }

  function buildPaidPayload(endpoint, receipt) {
    if (endpoint === "/api/v1/oracle/xlm-signal") {
      return {
        signal: "BULLISH_MEAN_REVERSION",
        pair: "XLM/USDC",
        confidence: 0.87,
        spreadBps: 4.2,
        settlementSeconds: 5,
        receipt,
      };
    }
    if (endpoint === "/api/v1/audit/memo-check") {
      return {
        compliant: true,
        replayProtected: true,
        memoFormatValid: /^x402:[a-f0-9]{16}$/.test(receipt.memo),
        riskScore: 4,
        receipt,
      };
    }
    return {
      summary: `Verified Stellar Testnet settlement of ${receipt.amountXlm} XLM on ledger #${receipt.ledger}`,
      payer: receipt.payer,
      payTo: receipt.payTo,
      receipt,
    };
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, {
        service: "OrbitPay402",
        network: "stellar-testnet",
        merchant,
        endpoints: ENDPOINT_CATALOG,
        settledCount: spentTxHashes.size,
      });
      return;
    }

    if (ENDPOINT_CATALOG[url.pathname]) {
      const txHash = req.headers["x-payment-tx"];
      const memo = req.headers["x-payment-memo"];

      if (!txHash || !memo) {
        const challenge = createChallenge({
          endpoint: url.pathname,
          merchantPublicKey: merchant,
        });
        activeChallenges.set(challenge.memo, challenge);
        sendJson(
          res,
          402,
          {
            error: "Payment Required",
            message: "Pay the Stellar Testnet challenge and retry with X-Payment-Tx and X-Payment-Memo headers.",
            challenge,
          },
          {
            "WWW-Authenticate": `x402 network="testnet", asset="XLM", amount="${challenge.amount}", payTo="${challenge.payTo}", memo="${challenge.memo}"`,
          }
        );
        return;
      }

      if (spentTxHashes.has(String(txHash))) {
        sendJson(res, 409, {
          error: "Replay Rejected",
          message: "This Stellar transaction hash has already been redeemed for a previous x402 call.",
          txHash,
        });
        return;
      }

      const challenge = activeChallenges.get(String(memo));
      if (!challenge || challenge.endpoint !== url.pathname) {
        sendJson(res, 400, {
          error: "Unknown or Expired Challenge",
          message: "Request a fresh HTTP 402 challenge first.",
        });
        return;
      }

      const verification = await verifier({
        txHash: String(txHash),
        expectedPayTo: challenge.payTo,
        expectedAmount: challenge.amount,
        expectedMemo: challenge.memo,
      });

      if (!verification.valid) {
        sendJson(res, 402, {
          error: "Payment Verification Failed",
          reason: verification.reason,
          challenge,
        });
        return;
      }

      spentTxHashes.add(String(txHash));
      activeChallenges.delete(String(memo));

      sendJson(res, 200, {
        status: "SETTLED_ON_STELLAR_TESTNET",
        endpoint: url.pathname,
        data: buildPaidPayload(url.pathname, verification),
      });
      return;
    }

    sendJson(res, 404, { error: "Not Found" });
  });

  return { server, merchant };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4020);
  const { server, merchant } = createOrbitPayServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(`OrbitPay402 x402 server listening on http://localhost:${port}`);
    console.log(`Merchant Stellar Testnet Public Key: ${merchant}`);
  });
}
