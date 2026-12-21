import assert from "node:assert/strict";
import { test } from "node:test";
import { openStore } from "@lg/db";
import { buildApp } from "../../src/app.js";
import { loadEnv } from "../../src/env.js";

const TOKEN = "test-token";
const auth = { authorization: `Bearer ${TOKEN}` };
const URL_OF_PIC = "/assets/pic/w640.webp";

async function build() {
	const store = openStore(":memory:");
	const env = loadEnv({ CMS_TOKEN: TOKEN, WEB_ORIGIN: "http://localhost:4321" });
	for (const [id, kind] of [["pic", "image"], ["doc", "pdf"]] as const) {
		store.assets.create({ id, hash: id.padEnd(64, "0"), kind, ext: "png", mime: "image/png", bytes: 1, filename: id });
	}
	const start = Date.now() - 60 * 60_000;
	store.sessions.observe({
		category: "game",
		name: "Deadlock",
		startedAt: new Date(start).toISOString(),
		seenAt: new Date(start + 600_000).toISOString(),
		startedExact: true,
	});
	return { store, app: await buildApp(store, env) };
}

test("the override endpoints need a signed-in owner", async () => {
	const { app } = await build();
	for (const method of ["GET", "PUT", "DELETE"] as const) {
		const res = await app.inject({
			method,
			url: "/api/cms/art-overrides?kind=game",
			...(method === "GET" ? {} : { payload: { kind: "game", name: "Deadlock", assetId: "pic" } }),
		});
		assert.equal(res.statusCode, 401, method);
	}
	await app.close();
});

test("set, list and remove an image for a played game", async () => {
	const { app } = await build();
	const list = async () =>
		(await app.inject({ method: "GET", url: "/api/cms/art-overrides?kind=game", headers: auth })).json().rows;

	assert.deepEqual(await list(), [{ name: "Deadlock" }]);
	const put = await app.inject({
		method: "PUT",
		url: "/api/cms/art-overrides",
		headers: auth,
		payload: { kind: "game", name: "Deadlock", assetId: "pic" },
	});
	assert.equal(put.statusCode, 200);
	assert.deepEqual(await list(), [{ name: "Deadlock", image: URL_OF_PIC, assetId: "pic" }]);

	await app.inject({ method: "DELETE", url: "/api/cms/art-overrides", headers: auth, payload: { kind: "game", name: "Deadlock" } });
	assert.deepEqual(await list(), [{ name: "Deadlock" }]);
	await app.close();
});

test("an override for a name with no history is still listed", async () => {
	const { store, app } = await build();
	store.artOverrides.set("song", "Old Song", "Someone", "pic");
	const res = await app.inject({ method: "GET", url: "/api/cms/art-overrides?kind=song", headers: auth });
	assert.deepEqual(res.json().rows, [{ name: "Old Song", by: "Someone", image: URL_OF_PIC, assetId: "pic" }]);
	await app.close();
});

test("only an existing image can be chosen", async () => {
	const { app } = await build();
	for (const [assetId, status] of [["nope", 404], ["doc", 400]] as const) {
		const res = await app.inject({
			method: "PUT",
			url: "/api/cms/art-overrides",
			headers: auth,
			payload: { kind: "game", name: "Deadlock", assetId },
		});
		assert.equal(res.statusCode, status, assetId);
	}
	await app.close();
});
