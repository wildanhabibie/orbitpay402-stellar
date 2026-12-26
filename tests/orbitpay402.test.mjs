import test from "node:test";
import assert from "node:assert/strict";
import { createOrbitPayServer } from "../src/server.mjs";
import { createChallenge } from "../src/x402-stellar.mjs";

test("createChallenge emits valid x402 Stellar challenge with 16-hex nonce memo", () => {
  const c = createChallenge({
    endpoint: "/api/v1/oracle/xlm-signal",
    merchantPublicKey: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  });
  assert.equal(c.protocol, "x402-stellar-v1");
  assert.equal(c.asset, "XLM");
  assert.equal(c.amount, "0.2500000");
  assert.match(c.memo, /^x402:[a-f0-9]{16}$/);
});

test("HTTP 402 flow verifies payment, unlocks response, and blocks txHash replay with HTTP 409", async () => {
  const mockVerifier = async ({ txHash, expectedPayTo, expectedAmount, expectedMemo }) => ({
    valid: true,
    txHash,
    ledger: 123456,
    payer: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
    payTo: expectedPayTo,
    amountXlm: expectedAmount,
    memo: expectedMemo,
  });

  const { server } = createOrbitPayServer({
    merchantPublicKey: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    verifier: mockVerifier,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Unpaid request -> HTTP 402
    const r1 = await fetch(`${base}/api/v1/oracle/xlm-signal`);
    assert.equal(r1.status, 402);
    const { challenge } = await r1.json();

    // 2. Paid request -> HTTP 200
    const fakeHash = "a".repeat(64);
    const r2 = await fetch(`${base}/api/v1/oracle/xlm-signal`, {
      headers: { "X-Payment-Tx": fakeHash, "X-Payment-Memo": challenge.memo },
    });
    assert.equal(r2.status, 200);
    const body2 = await r2.json();
    assert.equal(body2.status, "SETTLED_ON_STELLAR_TESTNET");

    // 3. Replay same txHash -> HTTP 409
    const r3 = await fetch(`${base}/api/v1/oracle/xlm-signal`, {
      headers: { "X-Payment-Tx": fakeHash, "X-Payment-Memo": challenge.memo },
    });
    assert.equal(r3.status, 409);
  } finally {
    server.close();
  }
});
