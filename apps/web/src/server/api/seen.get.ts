import { forwardPulse } from "../utils/pulse";

/** A transparent 1x1 GIF. */
const PIXEL = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), (c) => c.charCodeAt(0));

/**
 * The image the page's stylesheet asks for. Only something that renders the page
 * requests it, also with JavaScript off. It has no query and no identifier.
 */
export default defineEventHandler(async (event) => {
  await forwardPulse(event);
  setHeader(event, "content-type", "image/gif");
  setHeader(event, "cache-control", "no-store");
  return PIXEL;
});
