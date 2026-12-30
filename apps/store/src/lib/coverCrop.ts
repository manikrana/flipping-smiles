// The wraparound cover image (back cover + spine + front cover, ~1.882:1,
// generated at 4800x2550 -- see apps/studio's generateCoverSpread) needs to
// show ONLY the front-cover portion in customer-facing thumbnails, cropped
// precisely to the real front content zone, not just "mostly the right side".
//
// A plain `object-fit: cover` in a SQUARE box reveals the right-hand 2550 of
// the 4800px, which bleeds in a sliver of the spine, so the image is scaled up
// ~1.13x. The slice is centred on the middle of the front half (x = 3600),
// because that is where the cover art is composed. It used to be anchored to the
// right edge, but the last ~20mm there folds around the board: keeping it pushed
// the art left of the centred title.
export const FRONT_COVER_IMAGE_CLASSES = "object-cover object-right origin-[75.5%_50%] scale-[1.13]";
