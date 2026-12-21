/**
 * RAWG fetch layer (rawg.io Video Games Database API).
 *
 * Unlike the Steam integration this replaced, RAWG is cross-platform: it resolves
 * a bare game *name* (which is all Discord/Lanyard gives us) to cover art and a
 * genre for any title, not just Steam ones. A single API key, passed as a query
 * param; runs server-side during the metadata sweep. Kept separate from
 * `normalize` so the mapping stays testable without a network.
 */

import { err, ok, type Result } from "@lg/core";
import { fetchJson } from "../http.js";

export interface RawgConfig {
  /** RAWG API key (free tier). */
  apiKey: string;
  /** Injectable fetch, for tests. */
  fetchImpl?: typeof fetch;
}

/** The slice of a RAWG game record we use. RAWG returns far more; this is all the
 *  metadata cache needs. */
export interface RawgGame {
  name: string;
  slug?: string;
  /** Cover image URL on RAWG's CDN (`media.rawg.io`). Nullable in RAWG's schema. */
  background_image?: string | null;
  genres?: { name: string }[];
}

interface RawgSearchResponse {
  results?: RawgGame[];
}

const HOST = "https://api.rawg.io/api";
/** How many results to look through for one with the asked-for name. */
const RESULTS = 5;

/**
 * Search RAWG for a game by name, returning the first result that carries that
 * name, or null. RAWG's ranking is fuzzy even with `search_precise`, and a wrong
 * cover is worse than none: the Discord image or a tile stands in. Returns a typed Result: a down/slow RAWG is
 * expected, and the sweep degrades (leaves the name unresolved, retries next run)
 * rather than throwing.
 */
export async function searchRawgGame(name: string, config: RawgConfig): Promise<Result<RawgGame | null>> {
  const key = encodeURIComponent(config.apiKey);
  const q = encodeURIComponent(name);
  const opts = config.fetchImpl ? { fetchImpl: config.fetchImpl } : {};
  const res = await fetchJson<RawgSearchResponse>(
    `${HOST}/games?key=${key}&search=${q}&search_precise=true&page_size=${RESULTS}`,
    opts,
  );
  if (!res.ok) return err(res.error);
  const wanted = comparable(name);
  return ok(res.value.results?.find((game) => comparable(game.name) === wanted) ?? null);
}

/** A name without the differences that do not make it another game: case,
 *  accents, punctuation, spacing and trademark signs. */
function comparable(name: string): string {
  return name
    .replace(/[™®©]/g, "") // before NFKD, which spells ™ out as "TM"
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
