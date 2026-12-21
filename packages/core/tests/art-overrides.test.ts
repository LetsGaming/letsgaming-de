import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMusicArt, artOverrideKey, emptyArtOverrides } from "../src/index.js";

test("override keys ignore casing and surrounding space, and tell songs apart by artist", () => {
  assert.equal(artOverrideKey("game", "  Deadlock "), "deadlock");
  assert.equal(artOverrideKey("artist", " Charli XCX "), "charli xcx");
  assert.equal(artOverrideKey("song", "Home", "A"), artOverrideKey("song", " home ", " a "));
  assert.notEqual(artOverrideKey("song", "Home", "A"), artOverrideKey("song", "Home", "B"));
});

test("an override replaces a row's art and leaves the other rows alone", () => {
  const maps = emptyArtOverrides();
  maps.song.set(artOverrideKey("song", "Home", "A"), "/assets/x/w640.webp");
  maps.artist.set("a", "/assets/y/w640.webp");

  const songs = applyMusicArt(
    [
      { name: "Home", by: "A", artUrl: "old" },
      { name: "Home", detail: "A" },
      { name: "Home", by: "B", artUrl: "keep" },
    ],
    "song",
    maps,
  );
  assert.deepEqual(songs.map((r) => r.artUrl), ["/assets/x/w640.webp", "/assets/x/w640.webp", "keep"]);
  assert.equal(applyMusicArt([{ name: "A" }], "artist", maps)[0]?.artUrl, "/assets/y/w640.webp");
});
