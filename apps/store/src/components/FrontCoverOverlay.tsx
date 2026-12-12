import { frontCoverTextSvg } from "@kitabee/core";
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
  const [vertical, horizontal] = text.titlePosition.split("-");
  const glowX = horizontal === "left" ? 28 : horizontal === "right" ? 72 : 50;
  const glowY = vertical === "top" ? 28 : vertical === "bottom" ? 72 : 50;

  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      role="img"
      aria-label={[text.title, text.subtitle, text.companyName].filter(Boolean).join(". ")}
      style={{
        background: `radial-gradient(circle at ${glowX}% ${glowY}%, rgba(0,0,0,${overlayOpacity}) 0%, rgba(0,0,0,0) 65%)`,
      }}
    >
      <g style={{ filter: "drop-shadow(0 0.1px 0.18px rgba(0,0,0,0.5))" }}
        dangerouslySetInnerHTML={{ __html: frontCoverTextSvg(text) }} />
    </svg>
  );
}
