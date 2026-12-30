import { createServerClient } from "@/lib/supabase/server";
import { signAssets, resolveStoragePath } from "@/lib/supabase/assets";
import { getCompanyName } from "@/lib/brand";
import { notFound } from "next/navigation";
import Link from "next/link";
import { BookGallery } from "@/components/BookGallery";
import { StickyActionBar } from "@/components/StickyActionBar";
import { TrackedLink } from "@/components/TrackedLink";
import { loadBookSamples } from "@/lib/bookSamples";
import { BOOK_CTA, BOOK_CTA_NOTE } from "@/lib/bookCta";
import { TrackedImage } from "@/components/TrackedImage";
import { FrontCoverOverlay } from "@/components/FrontCoverOverlay";
import { ShippingNote } from "@/components/ShippingNote";
import { FRONT_COVER_IMAGE_CLASSES } from "@/lib/coverCrop";
import { DEFAULT_COVER_LAYOUT, DEFAULT_TEXT_PANEL_BG, DEFAULT_TEXT_STYLE } from "@/lib/supabase/types";
import { sampleHeroName, fillHeroName } from "@/lib/heroNames";
import { SHOW_REVIEWS } from "@/lib/socialProof";

export const dynamic = "force-dynamic";

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = createServerClient();

  const [{ data: story, error }, companyName] = await Promise.all([
    supabase
      .from("stories")
      .select("*")
      .eq("slug", slug)
      .eq("status", "ready")
      .eq("archived", false)
      .single(),
    getCompanyName(),
  ]);

  if (error || !story) notFound();
  const layout = { ...DEFAULT_COVER_LAYOUT, ...(story.cover_layout ?? {}) };

  const heroName = sampleHeroName(story);
  const title = fillHeroName(story.title, heroName);
  const createHref = `/books/${story.slug}/create`;

  const coverPath = story.cover_image_url ? resolveStoragePath(story.cover_image_url) : null;
  // The photo -> character pair is the one the homepage already uses.
  const demoPaths = ["marketing/hero/photo.jpg", "marketing/hero/cartoon.jpg"];
  const [signedMap, samples, { count: totalPages }] = await Promise.all([
    signAssets(supabase, coverPath ? [coverPath, ...demoPaths] : demoPaths),
    loadBookSamples(supabase, story),
    supabase.from("story_pages").select("id", { count: "exact", head: true }).eq("story_id", story.id),
  ]);
  if (coverPath) story.cover_image_url = signedMap[coverPath] || story.cover_image_url;
  const [demoPhoto, demoCartoon] = demoPaths.map((path) => signedMap[path]);

  // fire-and-forget server-side event — never awaited, never blocks render
  void Promise.resolve(
    supabase.from("analytics_events").insert({
      event_name: "book_viewed",
      story_id: story.id,
      properties: { slug },
    })
  ).catch(() => {});

  const cover = story.cover_image_url ? (
    <>
      <TrackedImage
        context="book_cover_detail"
        storyId={story.id}
        src={story.cover_image_url}
        alt={title}
        className={`w-full h-full ${FRONT_COVER_IMAGE_CLASSES}`}
      />
      {/* "boy" matches cover_image_url above -- keep them in sync if a girl cover ever renders here */}
      <FrontCoverOverlay
        title={title}
        subtitle={fillHeroName(layout.subtitle, heroName)}
        companyName={companyName}
        titlePosition={layout.titlePosition}
        titleColor={layout.titleColor}
        subtitleColor={layout.subtitleColor}
        titleSize={layout.titleSize}
        subtitleSize={layout.subtitleSize}
        overlayOpacity={layout.overlayOpacity}
        fontFamily={layout.fontFamily}
      />
    </>
  ) : (
    <div className="w-full h-full flex items-center justify-center text-8xl">📖</div>
  );

  return (
    // Bottom padding on phones keeps the footer clear of the pinned button.
    <div className="relative pt-16 pb-24 lg:pb-0 min-h-screen bg-gradient-to-b from-brand-100 via-accent-100 to-cream overflow-hidden">
      <div className="absolute top-24 -right-32 w-[28rem] h-[28rem] rounded-full bg-brand-400/40 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 -left-32 w-96 h-96 rounded-full bg-accent-400/35 blur-3xl pointer-events-none" />
      <div className="relative max-w-6xl mx-auto px-6 py-10 lg:py-12">
        <Link href="/books" className="inline-flex items-center gap-1.5 text-sm text-ink/60 hover:text-ink transition-colors mb-5 lg:mb-10">
          ← Back to all books
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 lg:gap-12 items-start">
          <div className="min-w-0">
            <BookGallery
              cover={cover}
              samples={samples}
              storyId={story.id}
              title={title}
              priceUsd={story.price_usd}
              totalPages={totalPages ?? 0}
              createHref={createHref}
              layoutType={story.layout_type}
              textStyle={{ ...DEFAULT_TEXT_STYLE, ...(story.text_style ?? {}) }}
              textPanelBg={story.text_panel_bg ?? DEFAULT_TEXT_PANEL_BG}
            />
          </div>

          <div className="min-w-0">
            <p className="mb-2 text-xs font-semibold text-brand-600 uppercase tracking-widest">
              Ages {story.age_min}–{story.age_max}
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-bold text-ink mb-3 leading-tight">{title}</h1>

            {SHOW_REVIEWS && (
              <div className="flex items-center gap-3 mb-4">
                <span className="text-brand-500">★★★★★</span>
                <span className="text-sm text-ink/40">4.9 · Loved by 500+ families</span>
              </div>
            )}

            <p className="text-ink/70 leading-relaxed mb-5">{fillHeroName(story.description ?? "", heroName)}</p>

            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-6">
              <span className="inline-flex items-baseline gap-1.5">
                <span className="text-2xl font-display font-bold text-ink">${story.price_usd}</span>
                <ShippingNote />
              </span>
              <span className="text-sm text-ink/60">hardcover</span>
            </div>

            <div className="glass rounded-3xl p-6 text-center">
              {demoPhoto && demoCartoon && (
                <div className="flex items-center justify-center gap-4 mb-4">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden border-4 border-white shadow-card rotate-[-3deg]">
                    <TrackedImage context="book_page_demo_photo" src={demoPhoto} alt="A child's photo" className="w-full h-full object-cover" />
                  </div>
                  <span className="text-2xl text-brand-500" aria-hidden="true">→</span>
                  <div className="w-20 h-20 rounded-2xl overflow-hidden border-4 border-white shadow-card rotate-[2deg]">
                    <TrackedImage context="book_page_demo_cartoon" src={demoCartoon} alt="The same child as a storybook character" className="w-full h-full object-cover" />
                  </div>
                </div>
              )}
              <h2 className="font-display font-semibold text-xl text-ink mb-1.5">Now picture your child in it</h2>
              <p className="text-sm text-ink/60 mb-5">Add a photo and see up to three pages with your child as the hero.</p>
              <TrackedLink
                id="book-cta"
                href={createHref}
                event="book_cta_clicked"
                storyId={story.id}
                placement="card"
                className="inline-flex items-center justify-center w-full bg-brand-500 hover:bg-brand-600 text-white font-bold px-4 py-4 rounded-2xl text-base transition-all hover:scale-[1.02] shadow-warm"
              >
                {BOOK_CTA}
              </TrackedLink>
              <p className="text-sm font-medium text-ink/80 mt-3">{BOOK_CTA_NOTE}</p>
              <p className="text-xs text-ink/60 mt-1.5">
                🔒 We never keep your child&apos;s photo.{" "}
                <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link>
              </p>
            </div>

            <ol className="mt-7 space-y-3.5">
              {[
                ["Add a photo", "We turn your child into a storybook character."],
                ["See the free preview", "Up to three finished pages, before you pay."],
                ["Get the hardcover", "We print it and ship it to your door."],
              ].map(([step, detail], i) => (
                <li key={step} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-500 text-sm font-bold text-white">{i + 1}</span>
                  <p className="text-sm leading-relaxed text-ink/70"><strong className="text-ink">{step}.</strong> {detail}</p>
                </li>
              ))}
            </ol>
            <Link href="/faq" className="mt-5 inline-block text-sm font-semibold text-brand-600 hover:text-brand-700">
              Questions about size, shipping or photos? →
            </Link>
          </div>
        </div>
      </div>

      <StickyActionBar watchId="book-cta">
        <div className="flex items-center gap-4">
          <span className="flex flex-col leading-tight">
            <span className="font-display text-lg font-bold text-ink">${story.price_usd}</span>
            <ShippingNote />
          </span>
          <TrackedLink
            href={createHref}
            event="book_cta_clicked"
            storyId={story.id}
            placement="sticky"
            className="flex-1 rounded-2xl bg-brand-500 px-3 py-3.5 text-center text-sm font-bold text-white"
          >
            {BOOK_CTA}
          </TrackedLink>
        </div>
        <p className="mt-1.5 text-center text-xs text-ink/70">{BOOK_CTA_NOTE}</p>
      </StickyActionBar>
    </div>
  );
}
