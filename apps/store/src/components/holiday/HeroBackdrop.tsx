import Image from "next/image";

// Snowy moonlit village behind the holiday hero (illustration made for the
// site, public/holiday/hero-night-village.jpg). Shades darken it where the
// text sits: the left side on desktop, the lower half on phones (where the
// text stacks under the book), plus a little at the top for the nav.
export function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
      <Image
        src="/holiday/hero-night-village.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover object-bottom"
      />
      <div className="absolute inset-0 hidden lg:block bg-[linear-gradient(90deg,rgba(9,16,38,0.82)_0%,rgba(9,16,38,0.62)_32%,rgba(9,16,38,0.15)_58%,rgba(9,16,38,0)_75%),linear-gradient(0deg,rgba(9,16,38,0.55)_0%,rgba(9,16,38,0)_35%),linear-gradient(180deg,rgba(9,16,38,0.45)_0%,rgba(9,16,38,0)_18%)]" />
      <div className="absolute inset-0 lg:hidden bg-[linear-gradient(180deg,rgba(9,16,38,0.35)_0%,rgba(9,16,38,0.25)_30%,rgba(9,16,38,0.72)_52%,rgba(9,16,38,0.82)_100%)]" />
    </div>
  );
}
