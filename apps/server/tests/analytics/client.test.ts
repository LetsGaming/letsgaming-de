import assert from "node:assert/strict";
import { test } from "node:test";
import { createClientResolver } from "../../src/analytics/client.js";

const EDGE = "172.71.164.49";
const VISITOR = "198.51.100.7";
const FORGED = "66.249.64.5";

test("through the CDN, the client is what the CDN says, not what the visitor sent", () => {
  const resolve = createClientResolver({ trustProxy: true });
  assert.deepEqual(
    resolve({ peer: "10.0.0.2", forwardedFor: `${FORGED}, ${VISITOR}, ${EDGE}`, cfConnectingIp: VISITOR }),
    { ip: VISITOR, viaCdn: true },
    "a forged leftmost entry is ignored",
  );
  assert.deepEqual(resolve({ peer: "10.0.0.2", forwardedFor: `${VISITOR}, ${EDGE}` }), { ip: VISITOR, viaCdn: true });
  assert.deepEqual(
    resolve({ peer: "10.0.0.2", forwardedFor: "198.51.100.9, 2606:4700:3030::6815:1a2b", cfConnectingIp: "2001:db8::1" }),
    { ip: "2001:db8::1", viaCdn: true },
  );
});

test("a client that reached the origin directly cannot claim the CDN or another address", () => {
  const resolve = createClientResolver({ trustProxy: true });
  assert.deepEqual(
    resolve({ peer: "10.0.0.2", forwardedFor: `${FORGED}, ${EDGE}, ${VISITOR}`, cfConnectingIp: FORGED }),
    { ip: VISITOR, viaCdn: false },
    "only the hop the site's proxy appended counts",
  );
});

test("without a trusted proxy the connection itself is the client", () => {
  const resolve = createClientResolver({ trustProxy: false });
  assert.deepEqual(resolve({ peer: VISITOR, forwardedFor: `${FORGED}, ${EDGE}`, cfConnectingIp: FORGED }), {
    ip: VISITOR,
    viaCdn: false,
  });
  assert.deepEqual(resolve({ peer: "127.0.0.1" }), { ip: "127.0.0.1", viaCdn: false });
});

test("forwarding headers from a public peer are ignored even with a trusted proxy configured", () => {
  const resolve = createClientResolver({ trustProxy: true });
  assert.deepEqual(resolve({ peer: "203.0.113.80", forwardedFor: `${VISITOR}, ${EDGE}`, cfConnectingIp: FORGED }), {
    ip: "203.0.113.80",
    viaCdn: false,
  });
  assert.deepEqual(resolve({ peer: "::ffff:192.168.2.12", forwardedFor: `${VISITOR}, ${EDGE}` }), { ip: VISITOR, viaCdn: true });
});

test("a garbage client header falls back to the hop the CDN appended", () => {
  const resolve = createClientResolver({ trustProxy: true });
  assert.deepEqual(resolve({ peer: "10.0.0.2", forwardedFor: `${VISITOR}, ${EDGE}`, cfConnectingIp: "<script>" }), {
    ip: VISITOR,
    viaCdn: true,
  });
});
