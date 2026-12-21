import assert from "node:assert/strict";
import { test } from "node:test";
import { artOverrideKey, emptyArtOverrides, normalizePresence } from "../src/index.js";

const data = {
  discord_status: "online" as const,
  listening_to_spotify: true,
  spotify: { song: "Home", artist: "A; B", album: "LP", album_art_url: "https://i.scdn.co/image/auto" },
  activities: [{ type: 0, name: "Deadlock", application_id: "1", assets: { large_image: "2" } }],
};

const images = (maps = emptyArtOverrides()) =>
  normalizePresence(data, ["game", "music"], [], maps).cards.map((c) => c.image);

test("live cards use the chosen game and song images", () => {
  const maps = emptyArtOverrides();
  maps.game.set("deadlock", "/assets/g/w640.webp");
  maps.song.set(artOverrideKey("song", "Home", "A; B"), "/assets/s/w640.webp");
  assert.deepEqual(images(maps), ["/assets/s/w640.webp", "/assets/g/w640.webp"]);
});

test("a song without its own image takes the first artist's", () => {
  const maps = emptyArtOverrides();
  maps.artist.set("a", "/assets/a/w640.webp");
  assert.equal(images(maps)[0], "/assets/a/w640.webp");
});

test("without an override the Discord and Spotify images stay", () => {
  assert.deepEqual(images(), ["https://i.scdn.co/image/auto", "https://cdn.discordapp.com/app-assets/1/2.png"]);
});
