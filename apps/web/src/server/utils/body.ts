/** The request body as text, or null once it grows past `max` bytes. Nothing past that is kept. */
export async function readBounded(chunks: AsyncIterable<Uint8Array>, max: number): Promise<string | null> {
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for await (const chunk of chunks) {
    size += chunk.byteLength;
    if (size > max) return null;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
