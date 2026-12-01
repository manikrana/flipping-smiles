# Kitabee

Personalized children's storybook platform. Authors create story templates in Studio; customers order personalized copies (with their child's name and photo) through the Store.

---

## Local development

Install dependencies with `pnpm install`, then start the apps with `pnpm dev`.

## Paid order delivery

Stripe payment confirmation records the order and queues a receipt and full-book generation in the same database transaction. Studio sends the receipt and builds the book independently. Final PDF export, including Studio's manual export, queues the download email after the PDF is saved. The email link is valid for 30 days and exchanges its private token for a five-minute Storage download. Review PDFs use a separate path. Sending a printed book to Gelato remains an operator action.

Production setup:

1. Apply the order fulfillment migrations through `supabase/migrations/0074_cart_shipping_quotes.sql` to Supabase before deploying the updated apps.
2. Configure Store's Stripe keys and verify the `payment_intent.succeeded` webhook at `https://www.flippingsmiles.com/api/webhooks/stripe`. Use the same `FULFILLMENT_WEBHOOK_SECRET` in Store and Studio. Set Store's `STUDIO_APP_URL` to Studio's private HTTP URL and listening port. Configure `RESEND_API_KEY` and the existing generation credentials in Studio.
3. Add a separate Railway cron service from the same repo and production environment. Keep the repo root, set the start command to `node scripts/run-order-fulfillment.mjs` and the schedule to `*/5 * * * *`. Give this service the same `STUDIO_APP_URL` and `FULFILLMENT_WEBHOOK_SECRET`. The cron wakes Studio to pick up missed, interrupted, or manually queued jobs. [Railway cron documentation](https://docs.railway.com/cron-jobs)
4. Verify a Stripe test-mode order with a test recipient and test book. Check receipt arrival, the final PDF and download, and the absence of a duplicate send after retrying the webhook. Inspect `order_fulfillment_jobs` for job status, attempts, and terminal errors. Investigate a terminal generation failure in Studio before retrying, and check Resend for prior acceptance before replaying a terminal email job.

Studio emails the admin once per order when the final PDF is saved, and once per failure stage when a job exhausts retries or Studio cannot confirm a print submission. Set `FULFILLMENT_ADMIN_EMAIL` in Studio to override its existing admin recipient. Set `STUDIO_ADMIN_URL` to the Studio origin that the recipient opens in their browser. It defaults to `http://localhost:3001`.

The Orders page lists books ready for review and orders that need attention, including overdue jobs, page checks, missing print inputs, and failed print submissions. Check this queue if Resend is unavailable. Check the Stripe webhook delivery log if a paid checkout is still marked unpaid. If Studio cannot confirm print submission, search Gelato by the full Studio order ID before retrying.

## Shipping at checkout

New Stripe checkouts keep the recipient name, email, phone, and address on a Stripe Customer linked to the PaymentIntent. Supabase stores the PaymentIntent ID and selected shipping method, price, and estimate. Existing orders continue to use their saved delivery details. Studio gets the email or address on demand from Store using the shared `FULFILLMENT_WEBHOOK_SECRET`. Set Studio's optional `STORE_APP_URL` to the Store origin when using a custom environment. Its defaults are the local Store in development and the public Store in production.

Set `GELATO_API_KEY` and `GELATO_LIVE_SHIPPING=true` in **Store** to enable shipping choices. Keep Studio's print key configured. Store quotes each book as a separate parcel to match Studio fulfillment, shows Standard and Express when available, and re-quotes before creating the Stripe PaymentIntent. Book discounts apply to the books. Stripe collects the discounted book subtotal plus shipping in one payment. Studio sends the selected service to Gelato after print approval.

Verify with Stripe test keys and a test recipient on the local or staging Store. Select a shipping option, check the PaymentIntent amount and Stripe Customer, and use a signed test webhook to verify the receipt job and shipping selection. For an existing order, only click **Approve & Send to Print** when you intend to submit it or are using a non-production Gelato account.

---

## Monorepo structure

```
apps/
  studio/       # Internal tool — story creation, character management, scene generation
  store/        # Customer-facing storefront — ordering, payment, PDF delivery
packages/
  core/         # Shared types and utilities
  pdf-engine/   # PDF generation from story + order data
supabase/
  migrations/   # Ordered SQL migrations (0001 → latest)
```

---

## Studio workflow

Studio is an internal tool used to build story templates before they go live in the Store. A complete story requires: characters → reference images → LoRA training → story pages → scene images.

### Step 1 — Create characters

Go to **Characters → New character**.

- **Name**: how the character will be referred to internally (e.g. "The Green Dragon")
- **Visual description**: physical appearance only — species, colors, proportions, distinctive features. No style keywords.
  - Use the **✦ Enhance** button to open a copy-paste instruction block. Paste it into Gemini or ChatGPT to get an image-generation-optimised rewrite, then paste the result back and hit Apply.
  - Good example: `small chubby emerald-green dragon, pale lime-yellow belly, round golden-amber eyes, two short ivory curved horns, tiny folded turquoise wings, smooth iridescent scales with darker green ridge along spine`
  - Bad example: `a green dragon` (too vague — model will invent different colors every time)
- Hit **Create character** to save.

### Step 2 — Generate reference images

On the character page, hit **Generate another** repeatedly until you have **5–10 reference images**.

- Each image is generated by flux-1.1-pro using the visual description
- Variations in angle and expression help the LoRA learn better
- **Delete any images that show wrong colors, wrong proportions, or off-style results** — consistency in the training set is more important than quantity
- Images are stored permanently in Supabase Storage (not expiring Replicate URLs)

### Step 3 — Train the LoRA

Once you have 5+ reference images, hit **Train character**.

- Training takes **10–15 minutes**
- You can navigate away — the characters list shows a spinning "Training" badge and updates automatically when done
- Each training run creates a fresh public Replicate model (named `kitabee-c{id}-{timestamp}`)
- When training completes, `lora_status` is set to `ready` and `lora_url` is stored in the DB
- If training gets stuck, use the **Stuck? Reset** link to clear the status and retrain

> Retrain whenever you update or delete reference images — the LoRA reflects only the images present at training time.

### Step 4 — Create a story

Go to **Stories → New story**.

- **Title, slug, description**: standard metadata
- **Hero description**: describes the child's placeholder character (e.g. `6-year-old boy, warm brown skin, large round hazel eyes, short wavy dark-brown hair, cobalt-blue t-shirt, olive-green cargo shorts`). Use **✦ Enhance** to optimise. This is prepended to every scene prompt.
- **Age range, price, languages**: configure per story
- **Cast**: add characters from the global library that appear in this story

### Step 5 — Write pages

Each page has:

- **Story text**: the narrative. Use `{{hero_name}}` where the child's name should appear.
- **Scene prompt**: describes the action and composition for that page's illustration. Use **✦ Enhance** to optimise.
  - Good example: `medium-wide shot, boy crouching near a large mossy rock, dragon peeking out from behind it, dappled sunlight through tall trees, low camera angle`
  - Bad example: `they meet in the forest` (no composition, no shot type)
- **Characters on this page**: select which cast characters appear in this scene. Only selected characters' LoRAs are applied.

### Step 6 — Generate scene images

On the story page, scroll to **Background scenes** and hit **Generate all**.

- Pages with trained LoRA characters use `flux-dev-lora` with the character's weights
- Pages with no trained characters fall back to `flux-1.1-pro` (text-only)
- Trigger words are automatically placed at the start of the prompt; LoRA scale is 1.0
- Images are stored permanently in Supabase Storage
- Use **Regenerate** on individual pages if a result is poor
- Use **Stuck? Reset** if the spinner freezes

### Tips for consistent characters

1. Write hyper-specific descriptions — exact color names matter (`emerald green` vs `green`)
2. Use the Enhance button for both character descriptions and scene prompts
3. Delete reference images that show color or proportion drift before training
4. Retrain after cleaning up reference images — the first train is rarely the best
5. Keep LoRA scale at 1.0; higher values (1.2+) cause the character to dominate or disappear

---

## Cost breakdown per story

### One-time per character (LoRA training)
| Item | Model | Approx. cost |
|------|-------|-------------|
| Reference image generation (×8) | flux-1.1-pro | ~$0.32 |
| LoRA training (1000 steps) | ostris/flux-dev-lora-trainer | ~$2–4 |
| **Total per character** | | **~$2.50–4.50** |

Characters are trained once and reused across all stories and all orders — training cost is fully amortized.

### Per story (scene generation, paid once)
| Item | Model | Approx. cost |
|------|-------|-------------|
| Scene generation per page (with LoRA) | flux-dev-lora | ~$0.05–0.08 |
| Scene generation per page (text-only) | flux-1.1-pro | ~$0.04 |
| 10-page story (mixed) | | ~$0.50–0.80 |
| **Total per story** | | **~$0.50–1** |

Scenes are generated once and reused for every customer order — no per-order image cost.

### Per customer order
| Item | Cost |
|------|------|
| PDF generation | negligible (server-side) |
| Supabase Storage (images) | ~$0 (included in plan) |
| **Marginal cost per order** | **<$0.01** |

---

## Architecture

### Tech stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 15 (App Router) |
| Database | Supabase (Postgres) |
| Storage | Supabase Storage (`assets` bucket) |
| Image generation | Replicate API |
| LoRA training | ostris/flux-dev-lora-trainer on Replicate |
| Scene generation (LoRA) | black-forest-labs/flux-dev-lora |
| Scene generation (text) | black-forest-labs/flux-1.1-pro |
| Reference generation | black-forest-labs/flux-1.1-pro |
| Monorepo | Turborepo + pnpm workspaces |

### Key database tables

| Table | Purpose |
|-------|---------|
| `cast_characters` | Global character library. Stores `lora_status`, `lora_url`, `trigger_word`, `lora_training_id` |
| `cast_character_references` | Reference images per character. URLs point to Supabase Storage |
| `stories` | Story templates with metadata and hero description |
| `story_pages` | Pages with story text, scene prompt, and generated `image_url` |
| `story_cast` | Which characters are in a story |
| `page_cast` | Which characters appear on each page (drives LoRA selection) |
| `orders` | Customer orders linking a story + child details |
| `order_pages` | Per-page personalised renders for each order |

### Storage layout (`assets` bucket)

```
reference-images/{characterId}/{uuid}.webp      # Character reference images
lora-training/{characterId}/training.zip        # Training image zip (input to trainer)
scene-images/{pageId}/{predictionId}.webp       # Generated scene backgrounds
```

### Scene generation flow

```
generateSinglePage(storyId, pageId)
  → getStoryContext()          # fetch hero description
  → getPageCharacterInfo()     # fetch page_cast → cast_characters (lora_url, trigger_word)
  → buildPrompt()              # trigger words first, then style + scene
  → startPrediction()
      if loraCharacters > 0   → flux-dev-lora (lora_weights + optional extra_lora)
      else                    → flux-1.1-pro (text only)
  → returns predictionId

pollBackgroundGeneration()
  → replicate.predictions.get()
  → on success: download image → upload to Supabase Storage → store permanent URL
```

### LoRA training flow

```
startLoraTraining(characterId)
  → fetch cast_character_references
  → download all reference images → zip
  → upload zip to Supabase Storage
  → replicate.models.create() → new public model (unique name per run)
  → replicate.trainings.create() → destination model
  → store lora_url + lora_training_id in DB (status: training)

pollLoraTraining(characterId, trainingId)
  → replicate.trainings.get()
  → on success: mark lora_status: ready (lora_url already stored at start)
```

### Prompt structure

```
{trigger_words}, Pixar 3D animated movie style, children's storybook illustration,
{hero_description}, {scene_prompt},
vibrant colors, cinematic lighting, highly detailed, 4k,
bottom 30 percent of image is a soft uncluttered area with minimal detail and gentle lighting,
no characters or busy elements in the lower third, clean space for text overlay
```

Trigger words (e.g. `CHAR3A2ABCCD`) are placed first so the LoRA activates at maximum strength.

---

## Environment variables

```env
# apps/studio
REPLICATE_API_TOKEN=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

---

## Running locally

```bash
pnpm install
pnpm dev          # starts studio on :3001, store on :3000
```

Migrations are applied via the Supabase dashboard SQL editor. Run files in `supabase/migrations/` in order.
