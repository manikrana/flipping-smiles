# Book reviews

A Stripe checkout with eligible hardcover orders queues one invitation when a book moves to delivered. Each additional delivery pushes the due date out to three days after that delivery. The job waits until the checkout has no other active books in progress. Existing delivered orders are never backfilled automatically. In Studio Orders, open an eligible order’s Review invitation section to confirm delivery or explicitly queue an older delivered order. Use the Orders invitation queue to track sending. The Reviews tab is for submitted reviews.

The email opens a private 30-day link. Each delivered book in the checkout can be reviewed once. The Store keeps review media in the private `review-media` bucket. Studio can publish the text alone, publish with consented media, mark a review as featured, or unpublish it. The Store lists published reviews on the relevant book page and featured reviews under Family stories. Book-only uploads are the default. Families can opt in to share one reaction photo or video. An adult parent or guardian must explicitly permit public display of the reaction, and Studio must approve it separately from book-only media. Keep names, addresses, school details and other identifying details out of all submissions. To honor a removal request, clear the family approval in Studio or hide the review. Pending reviews and private uploads are never selected for public pages. Previously issued media links can remain valid for up to ten minutes after unpublishing.

## Before activation

1. Apply migrations `0084_verified_book_reviews.sql` and `0085_family_review_testimonials.sql` in order before deploying the Store and Studio. They add the delivery trigger, review tables, consent fields, and private storage bucket. No emails are sent by the database.
2. On Studio, configure a stable random `REVIEW_RECIPIENT_SECRET` for email opt-outs and set `REVIEW_REPLY_POSTAL_ADDRESS` to the business mailing address. Set `REVIEW_STORE_ORIGIN` only for a nonproduction Store. Keep `REVIEW_REQUESTS_ENABLED=false` until ready.
3. Schedule `node scripts/send-review-invites.mjs` every 15–30 minutes with the Studio URL and existing fulfillment secret, or run the due queue from Studio → Orders → Review invitations. The existing generation worker has no review email responsibilities.
4. Test with a delivered test checkout and an inbox you control. Check the private link, book-only consent, separate family permission and approval, public display and opt-out. Verify a representative production Gelato delivery event before switching `REVIEW_REQUESTS_ENABLED=true`.

## Manual send from Studio

A delivered order’s **Test Email** button sends the checkout’s single review invitation immediately, after confirmation. It uses the checkout email and honors review opt-outs. Customer sends require `REVIEW_RECIPIENT_SECRET` and `REVIEW_REPLY_POSTAL_ADDRESS`. The automatic sender remains controlled by `REVIEW_REQUESTS_ENABLED`.

Apply migration `0086_manual_review_invitations.sql` before deploying the button. To send an authorized one-time test to the existing Studio admin inbox, insert that order’s ID into `review_test_recipients` with a short expiration before opening its detail page. The confirmation dialog shows the test inbox. The database removes the override as soon as it reserves the invitation and refuses a stale confirmation rather than switching recipients.

Emails use a persistent checkout job and a provider idempotency key. Studio lists failed invitations for investigation. After the safe retry window closes, confirm whether Resend accepted the first send before taking any manual action.
