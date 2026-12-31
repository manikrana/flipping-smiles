# Book reviews

A Stripe checkout with eligible hardcover orders queues one invitation when a book moves to delivered. Each additional delivery pushes the due date out to three days after that delivery. The job waits until the checkout has no other active books in progress. Existing delivered orders are never backfilled automatically. Studio can confirm delivery for a shipped order or explicitly queue an older delivered order.

The email opens a private 30-day link. Each delivered book in the checkout can be reviewed once. The Store keeps review media in the private `review-media` bucket. Studio can publish the text alone, publish with consented media, mark a review as featured, or unpublish it. The Store lists published reviews on the relevant book page and featured reviews under Family stories. Pending reviews and private uploads are never selected for public pages. Previously issued media links can remain valid for up to ten minutes after unpublishing.

## Before activation

1. Apply migration `0084_verified_book_reviews.sql` to the shared Supabase project. The migration adds the delivery trigger, tables, and private storage bucket. No emails are sent by the database.
2. On Studio, configure a stable random `REVIEW_RECIPIENT_SECRET` for email opt-outs and set `REVIEW_REPLY_POSTAL_ADDRESS` to the business mailing address. Set `REVIEW_STORE_ORIGIN` only for a nonproduction Store. Keep `REVIEW_REQUESTS_ENABLED=false` until ready.
3. Schedule `node scripts/send-review-invites.mjs` every 15–30 minutes with the Studio URL and existing fulfillment secret, or run the due queue from Studio → Reviews. The existing generation worker has no review email responsibilities.
4. Test with a delivered test checkout and an inbox you control. Check the private link, photo consent, moderation, public display and opt-out. Verify a representative production Gelato delivery event before switching `REVIEW_REQUESTS_ENABLED=true`.

Emails use a persistent checkout job and a provider idempotency key. Studio lists failed invitations for investigation. After the safe retry window closes, confirm whether Resend accepted the first send before taking any manual action.
