import Link from "next/link";
import { TrackedImage } from "../TrackedImage";
import { FrontCoverOverlay, type FrontCoverOverlayProps } from "../FrontCoverOverlay";
import { FRONT_COVER_IMAGE_CLASSES } from "@/lib/coverCrop";
import { HollySprig } from "./Decorations";

// Holiday hero visual: the Christmas book as a 3D hardcover (front cover,
// spine, page block, shadow), the child's photo as a tilted polaroid with an
// arrow onto the book, a holly sprig and a "New for Christmas" badge. The
// cover is the real front cover the store shows everywhere else (same crop +
// composited title as BookCard).
export function HolidayHeroBook({
  photoUrl,
  coverUrl,
  storyId,
  storySlug,
  storyTitle,
  ageMin,
  ageMax,
  overlay,
}: {
  photoUrl: string;
  coverUrl: string;
  storyId: string;
  storySlug: string;
  storyTitle: string;
  ageMin: number;
  ageMax: number;
  overlay: FrontCoverOverlayProps;
}) {
  return (
    <div className="relative w-full max-w-[270px] sm:max-w-[340px] mx-auto mt-14 mb-16 sm:mt-10 sm:mb-12 lg:my-0">
      <Link href={`/books/${storySlug}`} className="group block" aria-label={`See ${storyTitle}`}>
        <div className="fs-book-stage relative aspect-square">
          <div className="fs-book">
            <div className="fs-book-back" />
            <div className="fs-book-pages" />
            <div className="fs-book-spine" />
            <div className="fs-book-front" style={{ containerType: "size" }}>
              <TrackedImage
                context="homepage_holiday_hero_cover"
                storyId={storyId}
                src={coverUrl}
                alt={storyTitle}
                className={`w-full h-full ${FRONT_COVER_IMAGE_CLASSES}`}
              />
              <FrontCoverOverlay {...overlay} />
              <div className="fs-book-hinge" />
              <div className="fs-book-gloss" />
              <div className="absolute top-3 left-5 glass text-xs font-semibold text-ink/70 px-2.5 py-1 rounded-full z-[4]">
                Ages {ageMin}–{ageMax}
              </div>
              <span className="absolute top-3 right-3 z-[4] rounded-full bg-[#c8352d] px-3 py-2 text-[13px] font-semibold leading-none text-white shadow-[0_4px_12px_rgba(120,20,10,0.3)]">
                New for Christmas
              </span>
            </div>
          </div>
          <div className="fs-book-floor" />
        </div>
      </Link>

      <HollySprig className="absolute -left-2 -top-5 z-[5]" />

      {/* The child's photo, about to become the hero on the cover */}
      <figure className="absolute z-[5] m-0 -left-4 -bottom-[58px] w-[88px] sm:-left-16 sm:-bottom-8 sm:w-[132px] rotate-[-7deg] rounded-md bg-white fs-keep-white px-2 pt-2 text-center shadow-[0_18px_30px_-10px_rgba(0,0,0,0.55)]">
        <TrackedImage
          context="homepage_hero_photo"
          src={photoUrl}
          alt="Your child's photo"
          className="block w-full aspect-square object-cover rounded-[3px]"
        />
        <figcaption className="py-2 text-xs font-semibold text-[#5b4a36]">Your child</figcaption>
      </figure>
      <svg
        aria-hidden="true"
        width="96"
        height="80"
        viewBox="0 0 96 80"
        className="absolute z-[5] -left-[84px] bottom-[110px] overflow-visible pointer-events-none hidden sm:block"
      >
        <path d="M14 72 C 6 40, 30 12, 76 16" fill="none" stroke="#f0a35a" strokeWidth="5" strokeLinecap="round" />
        <path d="M64 4 L80 16 L64 28" fill="none" stroke="#f0a35a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
