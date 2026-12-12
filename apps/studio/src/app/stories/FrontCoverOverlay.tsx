import { frontCoverTextSvg, frontCoverTitleGlow } from "@kitabee/core";
import type { TitleBlockPosition } from "@/lib/supabase/types";

export type FrontCoverOverlayProps = {
  title: string;
  subtitle: string;
  companyName: string | null;
  titlePosition: TitleBlockPosition;
  titleColor: string;
  subtitleColor: string;
  titleSize: number;
  subtitleSize: number;
  overlayOpacity: number;
  fontFamily: string;
};

export function FrontCoverOverlay({ overlayOpacity, ...text }: FrontCoverOverlayProps) {
  // Shadow only behind the title block, not across the whole cover.
  const glow = frontCoverTitleGlow(text);

  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      role="img"
      aria-label={[text.title, text.subtitle, text.companyName].filter(Boolean).join(". ")}
      style={{
        background: `radial-gradient(ellipse ${glow.rx}% ${glow.ry}% at ${glow.cx}% ${glow.cy}%, rgba(0,0,0,${overlayOpacity}) 0%, rgba(0,0,0,${overlayOpacity * 0.6}) 45%, rgba(0,0,0,0) 100%)`,
      }}
    >
      <g style={{ filter: "drop-shadow(0 0.1px 0.18px rgba(0,0,0,0.5))" }}
        dangerouslySetInnerHTML={{ __html: frontCoverTextSvg(text) }} />
    </svg>
  );
}
