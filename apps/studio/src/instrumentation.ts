export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build" ||
        process.env.FULFILLMENT_DEDICATED_WORKER !== "true") return;

    const { runFulfillmentJobs } = await import("@/lib/orderFulfillment");

    // The generation worker records PDF completion and failures in the
    // database. Studio owns delivery of the resulting queued emails.
    async function pollEmails() {
      try {
        await runFulfillmentJobs(undefined, false);
      } catch (error) {
        console.error("[fulfillment] Studio email poll failed", error);
      } finally {
        setTimeout(() => void pollEmails(), 30_000).unref();
      }
    }

    void pollEmails();
  }
}
