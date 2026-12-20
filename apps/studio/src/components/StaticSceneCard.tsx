import React from "react";

export type StaticSceneVariant = "hook" | "compare" | "character" | "stat";

interface StaticSceneCardProps {
  variant: StaticSceneVariant;
  aspectClass?: string;
}

const FRAME_STAMP: Record<StaticSceneVariant, { frame: string; template: string }> = {
  hook: { frame: "F 024", template: "HOOK_TITLE" },
  compare: { frame: "F 125", template: "SPLIT_COMPARE" },
  character: { frame: "F 210", template: "CHAR_EXPLAIN" },
  stat: { frame: "F 295", template: "KINETIC_STAT" },
};

/**
 * Deterministic, zero-WebAudio still frame representation of Motivebox's flagship
 * 9:16 Remotion templates. Keeps marketing scroll at 60fps while reserving the
 * single live @remotion/player instance for the interactive Hero monitor.
 */
export const StaticSceneCard: React.FC<StaticSceneCardProps> = ({
  variant,
  aspectClass = "aspect-[9/16]",
}) => {
  const stamp = FRAME_STAMP[variant];

  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden rounded-sm bg-stage p-3.5 text-left text-[#ecedef] select-none sm:p-4 ${aspectClass}`}
    >
      {/* Top Frame Stamp Bar */}
      <div className="flex items-center justify-between border-b border-white/10 pb-2 font-mono text-[10px] text-[#a1a5ab]">
        <span>{stamp.frame}</span>
        <span>{stamp.template}</span>
      </div>

      {variant === "hook" && (
        <>
          <div className="my-auto space-y-3 py-3">
            <svg aria-hidden="true" viewBox="0 0 200 54" className="w-full" fill="none">
              <path
                d="M4 36 C 48 12, 88 46, 134 24 S 176 14, 196 22"
                stroke="#22d3ee"
                strokeWidth="1.75"
              />
              <line
                x1="134"
                y1="6"
                x2="134"
                y2="48"
                stroke="#ecedef"
                strokeOpacity="0.24"
                strokeDasharray="3 3"
              />
              <circle cx="134" cy="24" r="3.5" fill="#22d3ee" />
            </svg>
            <div className="space-y-2">
              <span className="inline-block rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-[#04141a] uppercase">
                BODY SCIENCE
              </span>
              <p className="font-display text-sm leading-snug font-semibold tracking-[-0.02em] text-[#ecedef] sm:text-base">
                Why Muscles Ache 2 Days Later
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-t border-white/10 pt-2.5 text-[11px] font-medium">
            <span className="text-[#a1a5ab]">Why do</span>
            <span className="rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-semibold text-[#04141a]">
              muscles
            </span>
            <span className="text-[#ecedef]">feel sore</span>
          </div>
        </>
      )}

      {variant === "compare" && (
        <>
          <div className="my-auto space-y-2 py-2">
            <div className="rounded-sm border border-white/12 bg-white/[0.03] p-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] text-[#a1a5ab]">
                <span>01 MYTH</span>
                <span>REJECTED</span>
              </div>
              <p className="mt-1 text-xs font-medium text-[#a1a5ab] line-through">
                Lactic acid buildup
              </p>
            </div>
            <div className="rounded-sm border border-[#22d3ee]/60 bg-[#22d3ee]/12 p-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] text-[#67e0f2]">
                <span>02 FACT</span>
                <span>VERIFIED</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-[#ecedef]">
                Microscopic fiber adaptation
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-t border-white/10 pt-2.5 text-[11px] font-medium">
            <span className="text-[#a1a5ab]">Not</span>
            <span className="rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-semibold text-[#04141a]">
              lactic
            </span>
            <span className="text-[#ecedef]">acid</span>
          </div>
        </>
      )}

      {variant === "character" && (
        <>
          <div className="my-auto flex flex-col gap-2.5 py-2">
            <div className="flex items-center gap-2.5 rounded-sm border border-white/12 bg-white/[0.03] p-2.5">
              {/* Crisp 2D Vector Host Silhouette (Raka) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 40 40"
                className="h-9 w-9 shrink-0 rounded-sm border border-white/15 bg-[#151619]"
              >
                <circle cx="20" cy="14" r="6.5" fill="#ecedef" />
                <circle cx="17.7" cy="13.8" r="2" fill="none" stroke="#0b0c0e" strokeWidth="1.2" />
                <circle cx="22.3" cy="13.8" r="2" fill="none" stroke="#0b0c0e" strokeWidth="1.2" />
                <path d="M9 36 C 10 25, 30 25, 31 36 Z" fill="#0891b2" />
              </svg>
              <div className="min-w-0">
                <div className="font-mono text-[9px] text-[#67e0f2]">HOST · RAKA</div>
                <div className="truncate text-xs font-semibold text-[#ecedef]">
                  pose:explaining
                </div>
              </div>
            </div>
            <p className="text-xs leading-snug text-[#ecedef]">
              Overnight repair strengthens sarcomere strands across the muscle belly.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-t border-white/10 pt-2.5 text-[11px] font-medium">
            <span className="text-[#a1a5ab]">tiny tears</span>
            <span className="rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-semibold text-[#04141a]">
              strengthen
            </span>
          </div>
        </>
      )}

      {variant === "stat" && (
        <>
          <div className="my-auto space-y-2.5 py-2">
            <span className="font-mono text-[9px] tracking-wider text-[#67e0f2] uppercase">
              DOMS RECOVERY WINDOW
            </span>
            <div className="rounded-sm border border-white/14 bg-[#151619] p-3">
              <div className="mb-tabular font-display text-2xl font-semibold tracking-[-0.03em] text-[#22d3ee] sm:text-3xl">
                48 hrs
              </div>
              <div className="mt-1 text-[11px] leading-snug text-[#a1a5ab]">
                Peak Delayed Onset Muscle Soreness
              </div>
            </div>
            <svg aria-hidden="true" viewBox="0 0 160 32" className="w-full" fill="none">
              <path
                d="M4 27 L 42 25 L 82 6 L 122 18 L 156 26"
                stroke="#22d3ee"
                strokeWidth="1.75"
              />
              <circle cx="82" cy="6" r="3" fill="#22d3ee" />
            </svg>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-t border-white/10 pt-2.5 text-[11px] font-medium">
            <span className="text-[#a1a5ab]">peaks</span>
            <span className="rounded-sm bg-[#22d3ee] px-1.5 py-0.5 font-semibold text-[#04141a]">
              48 hours
            </span>
            <span className="text-[#ecedef]">in</span>
          </div>
        </>
      )}
    </div>
  );
};
