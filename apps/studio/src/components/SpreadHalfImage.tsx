export function SpreadHalfImage({ src, alt, half }: {
  src: string;
  alt: string;
  half: "left" | "right";
}) {
  // Match the print renderer: scale one source half to the whole page.
  // Using object-cover from each edge can make the two page crops overlap.
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="absolute top-0 h-full max-w-none object-fill"
        style={{ width: "200%", left: half === "left" ? "0" : "-100%" }} />
    </div>
  );
}
