-- Images the owner chose for a game, song or artist. They win over whatever was
-- resolved automatically. `key` is artOverrideKey() from @lg/core; `name` and
-- `artist` keep the spelling for the CMS. Deleting the asset removes the override.
CREATE TABLE art_overrides (
  kind       TEXT NOT NULL CHECK (kind IN ('game', 'song', 'artist')),
  key        TEXT NOT NULL,
  name       TEXT NOT NULL,
  artist     TEXT,
  asset_id   TEXT NOT NULL REFERENCES assets (id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (kind, key)
);
