/**
 * CMS routes for the images the owner chooses for a game, song or artist, where
 * the automatic one is wrong or missing.
 */

import {
  applyMusicArt,
  ART_OVERRIDE_KINDS,
  artOverrideKey,
  gameMetaKey,
  type ArtOverrideKind,
} from "@lg/core";
import { artOverrideUrl, type Store } from "@lg/db";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth/guard.js";
import type { ServerEnv } from "../env.js";
import { badRequest, notFound } from "../errors.js";
import { schemas } from "../schemas.js";

/** The CMS searches this list itself, so it holds well more than the site shows. */
const MAX_ROWS = 300;
const ALL_TIME = "1970-01-01T00:00:00.000Z";

interface Target {
  kind: ArtOverrideKind;
  name: string;
  /** The artist of a song. */
  by?: string;
}

interface ArtRow {
  name: string;
  by?: string;
  /** What the site shows now. */
  image?: string;
  /** Set when the owner chose the image. */
  assetId?: string;
}

/** Everything recorded of one kind, most played first, with its automatic or chosen image. */
function recorded(store: Store, kind: ArtOverrideKind): ArtRow[] {
  if (kind === "game") {
    const meta = store.gameMeta.getAll();
    return store.sessions
      .playtime("game", ALL_TIME)
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, MAX_ROWS)
      .map(({ name }) => {
        const image = meta.get(gameMetaKey(name))?.coverUrl;
        return { name, ...(image ? { image } : {}) };
      });
  }
  const played =
    kind === "song" ? store.music.topSongs(ALL_TIME, MAX_ROWS) : store.music.topArtists(ALL_TIME, MAX_ROWS);
  return applyMusicArt(played, kind, store.artOverrides.urlMaps()).map((r) => ({
    name: r.name,
    ...(kind === "song" && r.by ? { by: r.by } : {}),
    ...(r.artUrl ? { image: r.artUrl } : {}),
  }));
}

export function registerArtOverrideRoutes(app: FastifyInstance, store: Store, env: ServerEnv): void {
  const preHandler = requireAuth(env);

  app.get<{ Querystring: { kind: ArtOverrideKind } }>(
    "/api/cms/art-overrides",
    {
      preHandler,
      schema: {
        querystring: { type: "object", required: ["kind"], properties: { kind: { enum: ART_OVERRIDE_KINDS } } },
      },
    },
    async (req) => {
      const { kind } = req.query;
      const chosen = new Map(
        store.artOverrides
          .list()
          .filter((o) => o.kind === kind)
          .map((o) => [artOverrideKey(kind, o.name, o.by), o]),
      );
      const rows = recorded(store, kind).map((row) => {
        const key = artOverrideKey(kind, row.name, row.by);
        const own = chosen.get(key);
        chosen.delete(key);
        return own ? { ...row, image: artOverrideUrl(own.assetId), assetId: own.assetId } : row;
      });
      // A choice stays visible, and removable, after its history is gone.
      for (const o of chosen.values()) {
        rows.push({
          name: o.name,
          ...(o.by ? { by: o.by } : {}),
          image: artOverrideUrl(o.assetId),
          assetId: o.assetId,
        });
      }
      return { rows };
    },
  );

  app.put<{ Body: Target & { assetId: string } }>(
    "/api/cms/art-overrides",
    { preHandler, schema: { body: schemas.artOverride } },
    async (req) => {
      const { kind, name, by, assetId } = req.body;
      const asset = store.assets.getById(assetId);
      if (!asset) throw notFound("No such asset.");
      if (asset.kind !== "image") throw badRequest("Choose an image.");
      store.artOverrides.set(kind, name, by, assetId);
      return { ok: true };
    },
  );

  app.delete<{ Body: Target }>(
    "/api/cms/art-overrides",
    { preHandler, schema: { body: schemas.artOverrideTarget } },
    async (req) => {
      store.artOverrides.remove(req.body.kind, req.body.name, req.body.by);
      return { ok: true };
    },
  );
}
