import React from "react";

export type StaticSceneVariant = "hook" | "compare" | "stat";

interface StaticSceneCardProps {
  variant: StaticSceneVariant;
  aspectClass?: string;
}

/**
 * Lightweight editorial preview of Motivebox's 9:16 Remotion templates.
 * Keep this close to the real starter palette: no fake glow, gradients, or UI chrome.
 */
export const StaticSceneCard: React.FC<StaticSceneCardProps> = ({
  variant,
  aspectClass = "aspect-[9/16]",
}) => {
  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden border border-white/10 bg-[#101317] p-4 text-left text-white select-none ${aspectClass}`}
    >
      {variant === "hook" && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[8px] tracking-[0.16em] text-white/55 uppercase">
              Body science / 08
            </span>
            <svg aria-hidden="true" viewBox="0 0 68 28" className="w-14" fill="none">
              <path d="M2 21L17 12L30 16L45 5L66 9" stroke="#E77A55" strokeWidth="2" />
              <circle cx="45" cy="5" r="2.5" fill="#E77A55" />
            </svg>
          </div>
          <div className="my-auto">
            <span className="font-mono text-[8px] tracking-[0.16em] text-[#E6A58C] uppercase">
              Opening frame
            </span>
            <div className="mt-3 border-l-[3px] border-[#E77A55] pl-3 text-[17px] leading-[1.04] font-semibold tracking-[-0.045em]">
              Why muscles ache two days later
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/15 pt-3 text-[9px] font-semibold">
            <span className="text-white/70">WHY</span>
            <span className="bg-[#E77A55] px-1.5 py-0.5 text-[#17100D]">MUSCLES</span>
            <span className="text-white/70">FEEL SORE</span>
          </div>
        </>
      )}

      {variant === "compare" && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[8px] tracking-[0.16em] text-[#E6A58C] uppercase">
              Myth / fact
            </span>
            <span className="font-mono text-[8px] text-white/45">02—04</span>
          </div>
          <div className="my-auto">
            <div className="border-t border-white/20 py-3">
              <div className="font-mono text-[8px] tracking-[0.12em] text-white/45">01 / MYTH</div>
              <div className="mt-1 text-[12px] leading-tight font-medium text-white/80">
                Lactic acid buildup
              </div>
            </div>
            <div className="border-t border-[#E77A55] py-3">
              <div className="font-mono text-[8px] tracking-[0.12em] text-[#E6A58C]">02 / FACT</div>
              <div className="mt-1 text-[12px] leading-tight font-semibold text-white">
                Muscle-fiber repair
              </div>
            </div>
          </div>
          <div className="border-t border-white/15 pt-3 text-[9px] font-semibold text-white/65">
            Separate the claim from the evidence.
          </div>
        </>
      )}

      {variant === "stat" && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[8px] tracking-[0.16em] text-[#E6A58C] uppercase">
              Recovery window
            </span>
            <span className="font-mono text-[8px] text-white/45">03 / 04</span>
          </div>
          <div className="my-auto">
            <div className="border-y border-[#E77A55] py-4">
              <div className="text-[42px] leading-none font-semibold tracking-[-0.08em] text-[#E77A55]">
                48h
              </div>
              <div className="mt-2 max-w-[18ch] text-[10px] leading-snug text-white/75">
                Peak delayed-onset muscle soreness
              </div>
            </div>
            <svg aria-hidden="true" viewBox="0 0 160 42" className="mt-4 w-full" fill="none">
              <path d="M2 34C30 34 34 30 54 23S87 4 108 10S137 28 158 15" stroke="#E77A55" strokeWidth="1.75" />
              <path d="M2 41H158" stroke="white" strokeOpacity=".18" strokeWidth="1" />
            </svg>
          </div>
          <div className="border-t border-white/15 pt-3 font-mono text-[8px] tracking-[0.12em] text-white/55 uppercase">
            Delayed onset · 48 hours
          </div>
        </>
      )}
    </div>
  );
};
