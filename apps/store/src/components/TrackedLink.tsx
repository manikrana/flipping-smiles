"use client";

import Link from "next/link";
import { track } from "@/lib/track";

/** A link that records one analytics event when it is clicked. */
export function TrackedLink({ event, storyId, placement, ...rest }: React.ComponentProps<typeof Link> & {
  event: string;
  storyId?: string;
  placement: string;
}) {
  return <Link {...rest} onClick={() => track(event, { story_id: storyId, properties: { placement } })} />;
}
