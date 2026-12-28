import { describe, expect, it } from "vitest";
import { readBounded } from "../../src/server/utils/body";

async function* chunks(...parts: string[]) {
  for (const p of parts) yield new TextEncoder().encode(p);
}

describe("readBounded", () => {
  it("joins the chunks of a body within the limit", async () => {
    expect(await readBounded(chunks("ab", "cd"), 4)).toBe("abcd");
  });

  it("gives up as soon as the body passes the limit, without reading on", async () => {
    let read = 0;
    async function* endless() {
      for (;;) {
        read++;
        yield new Uint8Array(3);
      }
    }
    expect(await readBounded(endless(), 8)).toBeNull();
    expect(read).toBe(3);
  });
});
