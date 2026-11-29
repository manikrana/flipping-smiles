# Order pipeline: sixth scene check, hero anatomy

**Why.** The five scene checks test likeness (identity), outfit (wardrobe), the rest of the scene (preservation), copies of the hero (single hero) and the text area (zone). None looks at the hero's body itself. A fill-in that draws a floating or detached head, a doubled collar or neck, or an extra limb would pass all five. A floating head did ship on a real preview; that one came from face refine, which is now guarded (#9). This closes the same hole one stage earlier.

**What.** `judgeHeroAnatomy` runs in `generateScene` in both `apps/store/src/app/orders/[id]/actions.ts` and `apps/studio/src/app/orders/generate/actions.ts`, after the single-hero check and before the text-zone check.
- It sends the hero's identity sheet and the full-resolution scene, not downscaled, because these defects are small on a spread.
- It returns SOUND or BROKEN. The prompt says that stylized proportions and occlusion are not defects, to keep false alarms down.
- BROKEN counts as a structural failure, like the other checks: the attempt is thrown out and the scene regenerates (up to `MAX_SWAP_ATTEMPTS` = 3). If every attempt fails some check, the existing fallback ships the best candidate and flags the page as unverified, so an order is never blocked.

**Cost.** About $0.0006 per attempt (new call types `order_anatomy_judge_page` / `_cover`, shown as "Page/Cover anatomy judge" in the order cost panel), plus a ~$0.09 regeneration only when it catches something.

**Watch for.** The server log line `failed anatomy judge: <reason>`. If it fires on images that look fine, the prompt is too strict. Loosen it, or drop the check by reverting this commit.
