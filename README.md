# Flipping Smiles

Personalized children's storybook platform. Authors create story templates in Studio; customers order personalized copies (with their child's name and photo) through the Store.

---

## Local development

Install dependencies with `pnpm install`. Copy each app's `.env.example` to `.env.local` and configure the services you use. Run `pnpm dev` to start Store on port 3000 and Studio on port 3001.

Apply the files in `supabase/migrations/` in order when setting up a database. Run `pnpm type-check` and `pnpm test:print-pagination` to verify local changes.

## Paid order delivery

Stripe payment confirmation records the order and queues a receipt and full-book generation in the same database transaction. Studio sends the receipt and builds the book independently. PDF export makes the book available for print review in Studio. After an operator approves the book and Gelato accepts the print submission, Studio queues and attempts the PDF email. The private email link stays valid for 30 days and downloads a reading PDF with facing pages side by side. Studio keeps separate print and review PDFs.

Production setup:

1. Apply pending Supabase migrations before deploying the updated apps.
2. Configure Store's Stripe keys and verify the `payment_intent.succeeded` webhook at `https://www.flippingsmiles.com/api/webhooks/stripe`. Use the same `FULFILLMENT_WEBHOOK_SECRET` in Store and Studio. Set Store's `STUDIO_APP_URL` to Studio's private HTTP URL and listening port. Configure `RESEND_API_KEY` and the existing generation credentials in Studio.
3. Add a private, always-on Railway worker service from the same repo and production environment. Keep the repo root, use `pnpm --filter @kitabee/studio type-check` as the build command and `pnpm --filter @kitabee/studio worker` as the start command. Match the Studio runtime and set the worker's Supabase, Gemini, generation-quality, Resend, and notification settings to the same values as Studio. Give the worker `STORE_APP_URL` and the existing `FULFILLMENT_WEBHOOK_SECRET` for its on-demand delivery lookup. Once the worker is polling successfully, set `FULFILLMENT_DEDICATED_WORKER=true` on Studio so the webhook leaves generation to the worker.
4. Verify a Stripe test-mode order with a test recipient and test book. Check receipt arrival and confirm the PDF email waits for a successful print submission in a test environment. Check the reading PDF download and retry the webhook to verify email deduplication. Inspect `order_fulfillment_jobs` for job status, attempts, and terminal errors. Investigate a terminal generation failure in Studio before retrying, and check Resend for prior acceptance before replaying a terminal email job.

Studio emails the admin once per order when the final PDF is saved, and once per failure stage when a job exhausts retries or Studio cannot confirm a print submission. Set `FULFILLMENT_ADMIN_EMAIL` in Studio to override its existing admin recipient. Set `STUDIO_ADMIN_URL` to the Studio origin that the recipient opens in their browser. It defaults to `http://localhost:3001`.

The worker checks the generation queue every five seconds and renews its 90-second lease every 15 seconds while working. After a restart, the next worker reclaims expired jobs and generates pages in order, skipping saved images. The existing retry limit and admin failure alerts still apply.

The Orders page lists books ready for review and orders that need attention, including overdue jobs, page checks, missing print inputs, and failed print submissions. Check this queue if Resend is unavailable. Check the Stripe webhook delivery log if a paid checkout is still marked unpaid. If Studio cannot confirm print submission, search Gelato by the full Studio order ID before retrying.

## Shipping at checkout

New Stripe checkouts keep the recipient name, email, phone, and address on a Stripe Customer linked to the PaymentIntent. Supabase stores the PaymentIntent ID and selected shipping method, price, and estimate. Existing orders continue to use their saved delivery details. Studio gets the email or address on demand from Store using the shared `FULFILLMENT_WEBHOOK_SECRET`. Set Studio's optional `STORE_APP_URL` to the Store origin when using a custom environment. Its defaults are the local Store in development and the public Store in production.

Set `GELATO_API_KEY` and `GELATO_LIVE_SHIPPING=true` in **Store** to enable shipping choices. Keep Studio's print key configured. Store quotes each book as a separate parcel to match Studio fulfillment, shows Standard and Express when available, and re-quotes before creating the Stripe PaymentIntent. Book discounts apply to the books. Stripe collects the discounted book subtotal plus shipping in one payment. Studio sends the selected service to Gelato after print approval unless an admin explicitly chooses an Express upgrade.

For manual upgrades, set `GELATO_HOLIDAY_UPGRADE_MAX_CENTS` in **Studio** only (for example, `800` for $8 per book). For print-ready Standard orders, Studio can check a fresh Express rate and submit the book with Express after admin approval. Stripe charges the original Standard rate. During the Christmas window, Studio’s upgrade estimate adds two business days to Gelato’s latest date, skipping weekends, Christmas Day and New Year’s Day.

Verify with Stripe test keys and a test recipient on the local or staging Store. Select a shipping option, check the PaymentIntent amount and Stripe Customer, and use a signed test webhook to verify the receipt job and shipping selection. For an existing order, only click **Approve & Send to Print** when you intend to submit it or are using a non-production Gelato account.

---

## Monorepo structure

```
apps/
  studio/       # Internal tool — story creation, character management, scene generation
  store/        # Customer-facing storefront — ordering, payment, PDF delivery
packages/
  core/         # Shared types and utilities
supabase/
  migrations/   # Ordered SQL migrations (0001 → latest)
```

---

## Studio workflow

1. Open **Characters → New character**, describe the character, and save. Generate a character sheet from the character editor so the story can reuse that design.
2. Create a story with its title, price, languages, and layout. Add the cast, write the pages, and assign the characters who appear in each scene.
3. Generate and approve the page illustrations in **Pages**. Gemini uses the scene prompt and available cast references. The hero is rendered as a silhouette in the template for later personalization.
4. Set up the cover and any opening or closing artwork. Use **Preview** to review the spreads, then publish the story to make it available in the Store.

The Store generates the customer's personalized preview. After payment, Studio generates the full book and print PDF. Review the result in **Orders** before sending it to Gelato.

## Services

| Service | Role |
|---------|------|
| Railway | Hosts Store, Studio, and the dedicated fulfillment worker |
| Supabase | Postgres and private Storage for book assets |
| Google Gemini | Character sheets, illustrations, and order personalization |
| Stripe | Checkout, payments, and delivery details |
| Gelato | Shipping quotes and print fulfillment |
| Resend | Customer emails and Studio alerts |

The optional identity harness has its own settings and usage instructions. [Identity harness](apps/studio/scripts/identity-harness/README.md)
