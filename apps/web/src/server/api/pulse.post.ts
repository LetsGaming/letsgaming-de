import { forwardPulse } from "../utils/pulse";

/** Events from the in-page script. */
export default defineEventHandler(async (event) => {
  await forwardPulse(event, (await readRawBody(event)) ?? "");
  setResponseStatus(event, 204);
  return null;
});
