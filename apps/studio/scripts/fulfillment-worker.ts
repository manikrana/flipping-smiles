import { setTimeout as sleep } from "node:timers/promises";
import { processFulfillmentJob } from "../src/lib/orderFulfillment";

const shutdown = new AbortController();
const stop = () => shutdown.abort();
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the worker");
  }

  console.info("[worker] Dedicated generation worker started");
  while (!shutdown.signal.aborted) {
    try {
      if (await processFulfillmentJob("generate", undefined, true)) continue;
    } catch (error) {
      console.error("[worker] Generation poll failed", error);
    }
    await sleep(5_000, undefined, { signal: shutdown.signal }).catch((error) => {
      if (!shutdown.signal.aborted) throw error;
    });
  }
  console.info("[worker] Dedicated generation worker stopped");
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
