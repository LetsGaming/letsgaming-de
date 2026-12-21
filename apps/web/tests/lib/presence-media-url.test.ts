import { expect, test } from "vitest";
import { apiUrl, presenceMediaUrl } from "../../src/lib/api";

test("an image from our own library is loaded directly, not through the relay", () => {
	expect(presenceMediaUrl({ url: "/assets/a/w640.webp", game: "Deadlock" })).toBe(apiUrl("/assets/a/w640.webp"));
});
