-- Covers cached before RAWG results were matched by name can belong to another
-- game. Forget them all; the metadata sweep looks them up again.
DELETE FROM game_metadata;
