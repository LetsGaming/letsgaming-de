import assert from "node:assert/strict";
import { test } from "node:test";
import { createDatacenterList, DATACENTER_SOURCES } from "../../src/analytics/datacenter.js";

const bodies: Record<string, string> = {
  aws: JSON.stringify({ prefixes: [{ ip_prefix: "3.0.0.0/8" }], ipv6_prefixes: [{ ipv6_prefix: "2600:1f00::/24" }] }),
  google: JSON.stringify({ prefixes: [{ ipv4Prefix: "34.64.0.0/10" }] }),
  oracle: JSON.stringify({ regions: [{ cidrs: [{ cidr: "129.146.0.0/17" }] }] }),
  digitalocean: "159.65.0.0/16,US,US-NY,New York,10013\n",
};
const fetchText = async (url: string) => bodies[DATACENTER_SOURCES.find((s) => s.url === url)!.id]!;

test("an address inside a published cloud range is a data-centre address", async () => {
  const list = createDatacenterList(fetchText);
  assert.equal(list.has("3.1.2.3"), false, "nothing is loaded yet");
  assert.deepEqual((await list.refresh()).failed, []);
  for (const ip of ["3.1.2.3", "2600:1f00::1", "34.65.0.1", "129.146.1.1", "159.65.4.4"]) assert.equal(list.has(ip), true, ip);
  for (const ip of ["198.51.100.7", "2a02:8109::1", "not an address"]) assert.equal(list.has(ip), false, ip);
});

test("a source that fails keeps its old ranges and does not drop the others", async () => {
  let broken = false;
  const list = createDatacenterList((url) => (broken && url.includes("amazonaws") ? Promise.reject(new Error("down")) : fetchText(url)));
  await list.refresh();
  broken = true;
  assert.deepEqual((await list.refresh()).failed, ["aws"]);
  assert.equal(list.has("3.1.2.3"), true);
});
