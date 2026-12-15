import { setTimeout as sleep } from "node:timers/promises";
import { processFulfillmentJob, runFulfillmentJobs } from "../src/lib/orderFulfillment";

const shutdown = new AbortController();
const stop = () => shutdown.abort();
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function poll(name: string, interval: number, run: () => Promise<boolean>) {
  while (!shutdown.signal.aborted) {
    try {
      if (await run()) continue;
    } catch (error) {
      console.error(`[worker] ${name} poll failed`, error);
    }
    await sleep(interval, undefined, { signal: shutdown.signal }).catch((error) => {
      if (!shutdown.signal.aborted) throw error;
    });
  }
}

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the worker");
  }
  console.info("[worker] Dedicated fulfillment worker started");
  await Promise.all([
    poll("generation", 5_000, () => processFulfillmentJob("generate", undefined, true)),
    poll("email", 30_000, async () => {
      await runFulfillmentJobs(undefined, false);
      return false;
    }),
  ]);
  console.info("[worker] Dedicated fulfillment worker stopped");
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
