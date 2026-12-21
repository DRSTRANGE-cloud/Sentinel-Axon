"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { LAB_TOUR_STEPS } from "../tutorial";

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface LabTourProps {
  open: boolean;
  onFinish: () => void;
  onSkip: () => void;
}

const POPOVER_WIDTH = 340;
const POPOVER_MARGIN = 14;
const SPOTLIGHT_PAD = 6;

function measureTarget(selector: string): Rect | null {
  const el = document.querySelector(selector);
  if (!(el instanceof HTMLElement)) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

export function LabTour({ open, onFinish, onSkip }: LabTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const step = LAB_TOUR_STEPS[stepIndex];
  const total = LAB_TOUR_STEPS.length;

  const updateRect = useCallback(() => {
    if (!open || completed || !step) return;
    setRect(measureTarget(step.target));
  }, [open, completed, step]);

  // Scroll the active step target into view safely and measure its bounding rect.
  useEffect(() => {
    if (!open || completed || !step) return;
    const el = document.querySelector(step.target);
    if (el instanceof HTMLElement) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
    const measureTimer = window.setTimeout(updateRect, 180);
    const onResizeOrScroll = () => updateRect();
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    return () => {
      window.clearTimeout(measureTimer);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [open, completed, step, updateRect]);

  // Move focus into the popover for keyboard accessibility.
  useEffect(() => {
    if (open) {
      popoverRef.current?.focus();
    }
  }, [open, stepIndex, completed]);

  // Keyboard shortcuts: Escape exits, ArrowRight advances, ArrowLeft goes back.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onSkip();
      } else if (!completed && event.key === "ArrowRight") {
        event.preventDefault();
        if (stepIndex < total - 1) setStepIndex((i) => i + 1);
        else setCompleted(true);
      } else if (!completed && event.key === "ArrowLeft" && stepIndex > 0) {
        event.preventDefault();
        setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, completed, stepIndex, total, onSkip]);

  if (!open) return null;

  const viewportW = typeof window !== "undefined" ? window.innerWidth : 1280;
  const viewportH = typeof window !== "undefined" ? window.innerHeight : 800;
  const width = Math.min(POPOVER_WIDTH, viewportW - 24);

  let popoverStyle: React.CSSProperties;
  if (completed || !rect) {
    popoverStyle = {
      top: "50%",
      left: Math.max(12, Math.round((viewportW - width) / 2)),
      width,
      transform: "translateY(-50%)",
    };
  } else {
    const spaceBelow = viewportH - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const estimatedH = 220;
    const left = Math.min(
      Math.max(12, rect.left),
      Math.max(12, viewportW - width - 12)
    );
    if (spaceBelow >= estimatedH + POPOVER_MARGIN) {
      popoverStyle = { top: rect.top + rect.height + POPOVER_MARGIN, left, width };
    } else if (spaceAbove >= estimatedH + POPOVER_MARGIN) {
      popoverStyle = { top: Math.max(12, rect.top - estimatedH - POPOVER_MARGIN), left, width };
    } else {
      popoverStyle = {
        bottom: 16,
        left: Math.max(12, Math.round((viewportW - width) / 2)),
        width,
      };
    }
  }

  return (
    <div
      className="fixed inset-0 z-[90]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lab-tour-title"
    >
      {/* Dimmed backdrop with optional spotlight cutout */}
      {!completed && rect ? (
        <div
          aria-hidden
          onClick={onSkip}
          className="fixed inset-0 cursor-default"
          style={{ background: "transparent" }}
        >
          <div
            className="pointer-events-none fixed rounded-sm border-2 border-accent transition-all duration-200 motion-reduce:transition-none"
            style={{
              top: Math.max(0, rect.top - SPOTLIGHT_PAD),
              left: Math.max(0, rect.left - SPOTLIGHT_PAD),
              width: rect.width + SPOTLIGHT_PAD * 2,
              height: rect.height + SPOTLIGHT_PAD * 2,
              boxShadow: "0 0 0 9999px rgba(8, 11, 15, 0.72)",
            }}
          />
        </div>
      ) : (
        <div aria-hidden onClick={onSkip} className="fixed inset-0 bg-[#080b0f]/75" />
      )}

      {/* Explanatory popover */}
      <div
        ref={popoverRef}
        tabIndex={-1}
        className="fixed z-[91] max-h-[85vh] overflow-y-auto border border-accent/60 bg-surface p-4 shadow-2xl outline-none transition-[top,left] duration-150 motion-reduce:transition-none"
        style={popoverStyle}
      >
        {completed ? (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-accent">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <h2 id="lab-tour-title" className="text-sm font-semibold text-foreground">
                  You&apos;re ready to explore
                </h2>
              </div>
              <button
                type="button"
                onClick={onFinish}
                aria-label="Close tour"
                className="text-text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-5 text-text-muted">
              Nothing in Detection Lab modifies live production rules. You can reopen this walkthrough anytime using <strong className="text-foreground">Take a tour</strong>.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onFinish}
                className="bg-accent px-3.5 py-1.5 text-xs font-semibold text-[#14171a] hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                  Step {stepIndex + 1} of {total}
                </p>
                <h2 id="lab-tour-title" className="mt-0.5 text-sm font-semibold text-foreground">
                  {step.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onSkip}
                aria-label="Exit tour"
                className="text-text-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-5 text-text-muted">{step.body}</p>

            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={onSkip}
                className="text-xs text-text-muted hover:text-foreground"
              >
                Skip tour
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  disabled={stepIndex === 0}
                  className="inline-flex h-7 items-center gap-1 border border-border bg-background px-2.5 text-xs text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stepIndex < total - 1) setStepIndex((i) => i + 1);
                    else setCompleted(true);
                  }}
                  className="inline-flex h-7 items-center gap-1 bg-accent px-3 text-xs font-semibold text-[#14171a] hover:opacity-90"
                >
                  {stepIndex < total - 1 ? (
                    <>
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    "Finish"
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
