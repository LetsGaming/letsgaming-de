import { readBounded } from "../utils/body";
import { forwardPulse } from "../utils/pulse";

/** A whole batch of events fits many times over. */
const MAX_BYTES = 16_384;

/** Events from the in-page script. */
export default defineEventHandler(async (event) => {
  const body = await readBounded(event.node.req, MAX_BYTES);
  if (body === null) throw createError({ statusCode: 413, statusMessage: "Payload too large" });
  await forwardPulse(event, body);
  setResponseStatus(event, 204);
  return null;
});
