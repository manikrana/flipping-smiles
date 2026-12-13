export function SpreadHalfImage({ src, alt, half }: {
  src: string;
  alt: string;
  half: "left" | "right";
}) {
  // Centre-crop the full spread identically on both pages, then reveal each half.
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="absolute top-0 h-full max-w-none object-cover object-center"
        style={{ width: "200%", left: half === "left" ? "0" : "-100%" }} />
    </div>
  );
}
