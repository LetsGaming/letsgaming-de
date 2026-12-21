import { artOverrideKey, emptyArtOverrides, type ArtOverrideKind, type ArtOverrideMaps } from "@lg/core";
import type { DatabaseSync } from "node:sqlite";
import type { AssetsRepo } from "./assets-repo.js";
import { asText, mapRows, type Row } from "./row-mapper.js";

export interface ArtOverride {
  kind: ArtOverrideKind;
  name: string;
  /** The artist of a song. */
  by?: string;
  assetId: string;
}

const USAGE_CONTEXT = "art-overrides";

/** Where the site loads an overridden image from: this origin, never a third party. */
export const artOverrideUrl = (assetId: string): string => `/assets/${assetId}/w640.webp`;

export function artOverridesRepo(db: DatabaseSync, assets: AssetsRepo) {
  const list = (): ArtOverride[] =>
    mapRows(db.prepare("SELECT kind, name, artist, asset_id FROM art_overrides ORDER BY kind, name"), (r: Row) => ({
      kind: asText(r.kind) as ArtOverrideKind,
      name: asText(r.name),
      ...(r.artist == null ? {} : { by: asText(r.artist) }),
      assetId: asText(r.asset_id),
    }));

  /** So the library shows where an image is used and warns before deleting it. */
  const recordUsage = () =>
    assets.recordUsage(
      USAGE_CONTEXT,
      list().map((o) => ({ assetId: o.assetId, label: o.name })),
    );

  return {
    list,

    set(kind: ArtOverrideKind, name: string, by: string | undefined, assetId: string): void {
      db.prepare(`
        INSERT INTO art_overrides (kind, key, name, artist, asset_id, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (kind, key) DO UPDATE SET
          name = excluded.name,
          artist = excluded.artist,
          asset_id = excluded.asset_id,
          updated_at = excluded.updated_at
      `).run(kind, artOverrideKey(kind, name, by), name, kind === "song" ? (by ?? "") : null, assetId, new Date().toISOString());
      recordUsage();
    },

    remove(kind: ArtOverrideKind, name: string, by?: string): void {
      db.prepare("DELETE FROM art_overrides WHERE kind = ? AND key = ?").run(kind, artOverrideKey(kind, name, by));
      recordUsage();
    },

    urlMaps(): ArtOverrideMaps {
      const maps = emptyArtOverrides();
      for (const o of list()) maps[o.kind].set(artOverrideKey(o.kind, o.name, o.by), artOverrideUrl(o.assetId));
      return maps;
    },
  };
}

export type ArtOverridesRepo = ReturnType<typeof artOverridesRepo>;
