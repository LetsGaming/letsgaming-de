import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "../src/index.js";

const asset = (id: string) => ({
  id,
  hash: id.repeat(64).slice(0, 64),
  kind: "image" as const,
  ext: "png",
  mime: "image/png",
  bytes: 1,
  filename: `${id}.png`,
});

test("an override wins over the RAWG cover and goes away when removed", () => {
  const store = openStore(":memory:");
  store.assets.create(asset("a"));
  store.gameMeta.put("Deadlock", { coverUrl: "https://media.rawg.io/wrong.jpg", genre: "Strategy" });

  store.artOverrides.set("game", "Deadlock", undefined, "a");
  assert.deepEqual(store.gameMeta.getAll().get("deadlock"), { coverUrl: "/assets/a/w640.webp", genre: "Strategy" });
  assert.equal(store.assets.usageCount("a"), 1);

  store.artOverrides.remove("game", "deadlock");
  assert.equal(store.gameMeta.getAll().get("deadlock")?.coverUrl, "https://media.rawg.io/wrong.jpg");
  assert.equal(store.assets.usageCount("a"), 0);
});

test("setting again replaces the image, and a game with no metadata still gets one", () => {
  const store = openStore(":memory:");
  store.assets.create(asset("a"));
  store.assets.create(asset("b"));
  store.artOverrides.set("game", "Unknown Game", undefined, "a");
  store.artOverrides.set("game", "unknown game", undefined, "b");
  assert.equal(store.gameMeta.getAll().get("unknown game")?.coverUrl, "/assets/b/w640.webp");
  assert.equal(store.artOverrides.list().length, 1);
});

test("deleting the image removes its override", () => {
  const store = openStore(":memory:");
  store.assets.create(asset("a"));
  store.artOverrides.set("song", "Home", "Someone", "a");
  assert.equal(store.artOverrides.urlMaps().song.size, 1);
  store.assets.remove("a");
  assert.equal(store.artOverrides.urlMaps().song.size, 0);
});
