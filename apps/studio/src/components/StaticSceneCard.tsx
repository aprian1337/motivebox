import React from "react";

export type StaticSceneVariant = "hook" | "compare" | "stat";

interface StaticSceneCardProps {
  variant: StaticSceneVariant;
  aspectClass?: string;
}

/**
 * Lightweight zero-runtime visual preview of Motivebox's 9:16 Remotion templates.
 * Avoids mounting multiple simultaneous @remotion/player instances and WebAudio contexts
 * on marketing pages so desktop & mobile Safari/Chrome scroll at 60fps with zero crashes.
 */
export const StaticSceneCard: React.FC<StaticSceneCardProps> = ({
  variant,
  aspectClass = "aspect-[9/16]",
}) => {
  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden rounded-xl bg-[#071120] p-4 text-left text-white select-none ${aspectClass}`}
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 55% at 50% 24%, rgba(34, 211, 238, 0.16) 0%, rgba(7, 17, 32, 0) 72%)",
      }}
    >
      {variant === "hook" && (
        <>
          <svg
            aria-hidden="true"
            viewBox="0 0 200 72"
            className="w-full opacity-75"
            fill="none"
          >
            <path
              d="M8 44 Q 56 14 104 42 T 192 34"
              stroke="#22D3EE"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle
              cx="154"
              cy="34"
              r="22"
              stroke="#38BDF8"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeDasharray="102 36"
            />
          </svg>
          <div className="my-auto space-y-2.5">
            <span className="inline-block rounded-full bg-[#22D3EE] px-2.5 py-0.5 text-[9px] font-bold tracking-wider text-[#041322] uppercase">
              BODY SCIENCE
            </span>
            <div className="border-l-2 border-[#22D3EE] pl-2.5 text-sm leading-tight font-bold text-white">
              Why Muscles Ache 2 Days Later
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-semibold">
            <span className="text-white/85">Why</span>
            <span className="rounded bg-[#0EA5E9] px-1.5 py-0.5 text-white">muscles</span>
            <span className="text-white/85">feel sore</span>
          </div>
        </>
      )}

      {variant === "compare" && (
        <>
          <div className="mt-4 space-y-2">
            <span className="inline-block rounded-full bg-[#0EA5E9] px-2 py-0.5 text-[8px] font-bold tracking-wider text-white uppercase">
              MYTH VS FACT
            </span>
            <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
              <div className="font-mono text-[8px] text-white/50">01 MYTH</div>
              <div className="mt-0.5 text-[11px] font-semibold text-white/90">
                Lactic acid buildup
              </div>
            </div>
            <div className="rounded-lg bg-[#22D3EE] p-2.5 text-[#041322]">
              <div className="font-mono text-[8px] font-bold opacity-75">02 FACT</div>
              <div className="mt-0.5 text-[11px] font-bold">
                Micro-fiber adaptation
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-semibold">
            <span className="text-white/80">Not</span>
            <span className="rounded bg-[#0EA5E9] px-1.5 py-0.5 text-white">lactic</span>
            <span className="text-white/80">acid</span>
          </div>
        </>
      )}

      {variant === "stat" && (
        <>
          <div className="my-auto flex flex-col items-center text-center">
            <span className="rounded-full bg-[#0EA5E9]/25 px-2.5 py-0.5 font-mono text-[8px] font-semibold tracking-wider text-[#22D3EE] uppercase">
              RECOVERY WINDOW
            </span>
            <div className="mt-3 w-full rounded-xl border border-[#22D3EE]/35 bg-[#0A1628]/90 px-3 py-4">
              <div className="font-mono text-2xl font-bold text-[#22D3EE]">48 hrs</div>
              <div className="mt-1 text-[9px] leading-snug text-white/75">
                Peak Delayed Onset Muscle Soreness
              </div>
            </div>
            <svg
              aria-hidden="true"
              viewBox="0 0 160 36"
              className="mt-3 w-full"
              fill="none"
            >
              <path
                d="M8 30 Q 52 28 80 8 T 152 26"
                stroke="#22D3EE"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 text-[10px] font-semibold">
            <span className="text-white/80">Peaks</span>
            <span className="rounded bg-[#0EA5E9] px-1.5 py-0.5 text-white">at 48h</span>
          </div>
        </>
      )}
    </div>
  );
};
