import React from "react";
import { Check } from "lucide-react";

export default function Stepper({ steps, current, onJump, completion }) {
  return (
    <nav className="flex flex-col" data-testid="stepper-nav">
      {steps.map((s, i) => {
        const isActive = i === current;
        const isComplete = !!completion?.[s.key];
        return (
          <button
            key={s.key}
            type="button"
            onClick={() => onJump(i)}
            data-testid={`stepper-step-${s.key}`}
            className={`group flex items-start gap-3 text-left px-4 py-3 border-l-4 transition-all duration-150 ${
              isActive
                ? "border-slate-900 bg-slate-100"
                : "border-transparent hover:bg-slate-50"
            }`}
          >
            <div
              className={`mt-0.5 h-6 w-6 shrink-0 rounded-md border flex items-center justify-center text-[11px] font-semibold ${
                isActive
                  ? "bg-slate-900 text-white border-slate-900"
                  : isComplete
                    ? "bg-[#00B7EF] text-white border-[#00B7EF]"
                    : "bg-white text-slate-500 border-slate-300"
              }`}
            >
              {isComplete && !isActive ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <div className="min-w-0">
              <div
                className={`text-[11px] font-semibold uppercase tracking-[0.15em] ${
                  isActive ? "text-slate-900" : "text-slate-500"
                }`}
              >
                Step {String(i + 1).padStart(2, "0")}
              </div>
              <div
                className={`text-sm ${
                  isActive ? "font-semibold text-slate-900" : "text-slate-700"
                }`}
              >
                {s.title}
              </div>
              {s.subtitle ? (
                <div className="text-xs text-slate-500 mt-0.5 truncate">
                  {s.subtitle}
                </div>
              ) : null}
            </div>
          </button>
        );
      })}
    </nav>
  );
}
