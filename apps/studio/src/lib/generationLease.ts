import type { createServerClient } from "@/lib/supabase/server";

export type GenerationLease = { jobId: string; attempt: number };

export class GenerationLeaseLost extends Error {
  constructor() {
    super("Generation lease lost");
  }
}

export async function renewGenerationLease(
  supabase: ReturnType<typeof createServerClient>,
  lease: GenerationLease,
) {
  const { data, error } = await supabase.rpc("renew_order_generation_lease", {
    p_job_id: lease.jobId, p_attempt: lease.attempt,
  });
  if (error) throw new Error(`Could not renew generation lease: ${error.message}`);
  if (!data) throw new GenerationLeaseLost();
  return data;
}
