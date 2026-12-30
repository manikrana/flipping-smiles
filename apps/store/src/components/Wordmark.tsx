import Image from "next/image";
import { storeTheme } from "@/lib/storeTheme";

export function Wordmark({ className, reversed = false }: { className?: string; reversed?: boolean }) {
  const logos = storeTheme.logos;
  if (logos) {
    return (
      <span className={className}>
        <Image
          src={reversed ? logos.footer : logos.header}
          alt="Flipping Smiles"
          width={246}
          height={174}
          className="mx-auto h-[1.7em] w-auto"
        />
      </span>
    );
  }

  return <span className={`font-script lowercase leading-none ${className ?? ""}`}>flipping smiles</span>;
}
