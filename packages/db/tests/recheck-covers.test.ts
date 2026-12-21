import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { resolveMigrationsDir, runMigrations } from "../src/index.js";

test("0023 forgets the cached covers so they are looked up again", () => {
  const before = mkdtempSync(join(tmpdir(), "lg-mig-0022-"));
  for (const f of readdirSync(resolveMigrationsDir())) {
    if (/^\d+_.+\.sql$/.test(f) && Number(f.slice(0, 4)) <= 22) copyFileSync(join(resolveMigrationsDir(), f), join(before, f));
  }
  const db = new DatabaseSync(":memory:");
  runMigrations(db, before);
  db.prepare("INSERT INTO game_metadata (name, cover_url, resolved_at) VALUES ('deadlock', 'u', '2026-01-01')").run();

  runMigrations(db, resolveMigrationsDir());
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM game_metadata").get()?.n, 0);
});
