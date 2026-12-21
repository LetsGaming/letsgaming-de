import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "@lg/db";
import { buildApp } from "../../src/app.js";
import { loadEnv } from "../../src/env.js";

async function build() {
	const store = openStore(":memory:");
	const env = loadEnv({ WEB_ORIGIN: "http://localhost:4321" });
	store.assets.create({
		id: "pic",
		hash: "a".repeat(64),
		kind: "image",
		ext: "png",
		mime: "image/png",
		bytes: 1,
		filename: "pic.png",
	});
	return { store, app: await buildApp(store, env) };
}

const URL_OF_PIC = "/assets/pic/w640.webp";

function playAnHourAgo(store: ReturnType<typeof openStore>) {
	const start = Date.now() - 60 * 60_000;
	const startedAt = new Date(start).toISOString();
	store.music.observe({
		trackId: "t1",
		song: "Home",
		artist: "Someone",
		album: "LP",
		albumArtUrl: "https://i.scdn.co/image/auto",
		startedAt,
		seenAt: new Date(start + 180_000).toISOString(),
	});
	return startedAt.slice(0, 10);
}

test("a song and an artist override replace the art in the day breakdown", async () => {
	const { store, app } = await build();
	const day = playAnHourAgo(store);
	store.artOverrides.set("song", "Home", "Someone", "pic");
	store.artOverrides.set("artist", "Someone", undefined, "pic");

	const body = (await app.inject({ method: "GET", url: `/api/music/day?day=${day}&tz=UTC` })).json();
	assert.equal(body.songs[0].art, URL_OF_PIC);
	assert.equal(body.artists[0].art, URL_OF_PIC);
	await app.close();
});

test("the image relay sends a game's tile request to the chosen image", async () => {
	const { store, app } = await build();
	store.artOverrides.set("game", "Deadlock", undefined, "pic");

	const res = await app.inject({ method: "GET", url: "/api/presence/media?game=Deadlock" });
	assert.equal(res.statusCode, 302);
	assert.equal(res.headers.location, URL_OF_PIC);
	await app.close();
});

test("the site view carries the chosen song and artist images", async () => {
	const { store, app } = await build();
	playAnHourAgo(store);
	store.artOverrides.set("song", "Home", "Someone", "pic");
	store.artOverrides.set("artist", "Someone", undefined, "pic");

	const body = (await app.inject({ method: "GET", url: "/api/site?locale=en" })).body;
	assert.ok(body.includes(`"name":"Home"`), "the song is on the site");
	assert.doesNotMatch(body, /i\.scdn\.co\/image\/auto[^}]*"name":"Home"/);
	assert.ok(body.split(URL_OF_PIC).length - 1 >= 2);
	await app.close();
});
