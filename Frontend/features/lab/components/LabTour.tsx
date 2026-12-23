"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Lightbulb, X } from "lucide-react";
import { LAB_TOUR_STEPS, type LabTourTab } from "../tutorial";

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

type Placement = "below" | "above" | "right" | "left" | "sheet" | "center";

interface LabTourProps {
  open: boolean;
  onFinish: () => void;
  onSkip: () => void;
  onSelectTab?: (tab: LabTourTab) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

const POPOVER_WIDTH = 400;
const POPOVER_MARGIN = 16;
const SPOTLIGHT_PAD = 6;
const ESTIMATED_POPOVER_H = 260;

function measureTarget(selector: string): Rect | null {
  const el = document.querySelector(selector);
  if (!(el instanceof HTMLElement)) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  return Array.from(nodes).filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function LabTour({ open, onFinish, onSkip, onSelectTab, returnFocusRef }: LabTourProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  const step = LAB_TOUR_STEPS[stepIndex];
  const total = LAB_TOUR_STEPS.length;

  const updateRect = useCallback(() => {
    if (!open || completed || !step) return;
    setRect(measureTarget(step.target));
  }, [open, completed, step]);

  // Restore focus to opener button when tour closes.
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      window.setTimeout(() => {
        returnFocusRef?.current?.focus();
      }, 0);
    }
  }, [open, returnFocusRef]);

  // Activate step tab if needed, wait for layout, scroll target into view, and measure.
  useEffect(() => {
    if (!open || completed || !step) return;
    let cancelled = false;
    let measureTimer: number | undefined;
    let settleTimer: number | undefined;
    let raf1: number | undefined;
    let raf2: number | undefined;

    if (step.tab && onSelectTab) {
      onSelectTab(step.tab);
    }

    const waitFrames = () => {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (cancelled) return;
          const el = document.querySelector(step.target);
          if (el instanceof HTMLElement) {
            const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
            const isTall = el.getBoundingClientRect().height > window.innerHeight * 0.75;
            el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: isTall ? "start" : "center" });
          }
          measureTimer = window.setTimeout(() => {
            if (!cancelled) updateRect();
          }, 120);
          settleTimer = window.setTimeout(() => {
            if (!cancelled) updateRect();
          }, 360);
        });
      });
    };

    const scrollTimer = window.setTimeout(waitFrames, step.tab ? 60 : 0);

    const onResizeOrScroll = () => updateRect();
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);

    return () => {
      cancelled = true;
      if (scrollTimer !== undefined) window.clearTimeout(scrollTimer);
      if (measureTimer !== undefined) window.clearTimeout(measureTimer);
      if (settleTimer !== undefined) window.clearTimeout(settleTimer);
      if (raf1 !== undefined) window.cancelAnimationFrame(raf1);
      if (raf2 !== undefined) window.cancelAnimationFrame(raf2);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
    };
  }, [open, completed, step, onSelectTab, updateRect]);

  // Move focus into the popover when opening or switching steps.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      popoverRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open, stepIndex, completed]);

  // Keyboard shortcuts + Tab focus trap inside popover.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onSkip();
        return;
      }
      if (event.key === "Tab" && popoverRef.current) {
        const focusable = getFocusableElements(popoverRef.current);
        if (focusable.length === 0) {
          event.preventDefault();
          popoverRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || active === popoverRef.current || !popoverRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !popoverRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (!completed && event.key === "ArrowRight") {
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
  const isMobileSheet = viewportW < 640;
  const width = isMobileSheet ? viewportW - 16 : Math.min(POPOVER_WIDTH, viewportW - 24);
  const progressPct = completed ? 100 : Math.round(((stepIndex + 1) / total) * 100);

  let placement: Placement = "center";
  let popoverStyle: React.CSSProperties;
  let arrowStyle: React.CSSProperties | null = null;

  if (completed || !rect) {
    placement = "center";
    popoverStyle = {
      top: "50%",
      left: Math.max(12, Math.round((viewportW - width) / 2)),
      width,
      transform: "translateY(-50%)",
    };
  } else if (isMobileSheet) {
    placement = "sheet";
    popoverStyle = {
      bottom: 8,
      left: 8,
      right: 8,
      width: "auto",
    };
  } else {
    const spaceBelow = viewportH - (rect.top + rect.height + SPOTLIGHT_PAD);
    const spaceAbove = rect.top - SPOTLIGHT_PAD;
    const spaceRight = viewportW - (rect.left + rect.width + SPOTLIGHT_PAD);
    const spaceLeft = rect.left - SPOTLIGHT_PAD;

    const candidates: Array<{ dir: "below" | "above" | "right" | "left"; score: number; fits: boolean }> = [
      { dir: "below", score: spaceBelow, fits: spaceBelow >= ESTIMATED_POPOVER_H + POPOVER_MARGIN },
      { dir: "above", score: spaceAbove, fits: spaceAbove >= ESTIMATED_POPOVER_H + POPOVER_MARGIN },
      { dir: "right", score: spaceRight, fits: spaceRight >= width + POPOVER_MARGIN },
      { dir: "left", score: spaceLeft, fits: spaceLeft >= width + POPOVER_MARGIN },
    ];
    const fitting = candidates.filter((c) => c.fits).sort((a, b) => b.score - a.score);
    const chosen = (fitting[0] ?? candidates.sort((a, b) => b.score - a.score)[0]).dir;
    placement = chosen;

    const targetCenterX = rect.left + rect.width / 2;
    const targetCenterY = rect.top + rect.height / 2;

    if (chosen === "below") {
      const top = clamp(rect.top + rect.height + SPOTLIGHT_PAD + POPOVER_MARGIN, 12, viewportH - ESTIMATED_POPOVER_H - 12);
      const left = clamp(targetCenterX - width / 2, 12, viewportW - width - 12);
      popoverStyle = { top, left, width };
      arrowStyle = {
        top: -6,
        left: clamp(targetCenterX - left - 6, 18, width - 30),
        borderTopWidth: 1,
        borderLeftWidth: 1,
      };
    } else if (chosen === "above") {
      const top = clamp(rect.top - SPOTLIGHT_PAD - POPOVER_MARGIN - ESTIMATED_POPOVER_H, 12, viewportH - ESTIMATED_POPOVER_H - 12);
      const left = clamp(targetCenterX - width / 2, 12, viewportW - width - 12);
      popoverStyle = { top, left, width };
      arrowStyle = {
        bottom: -6,
        left: clamp(targetCenterX - left - 6, 18, width - 30),
        borderBottomWidth: 1,
        borderRightWidth: 1,
      };
    } else if (chosen === "right") {
      const left = clamp(rect.left + rect.width + SPOTLIGHT_PAD + POPOVER_MARGIN, 12, viewportW - width - 12);
      const top = clamp(targetCenterY - ESTIMATED_POPOVER_H / 2, 12, viewportH - ESTIMATED_POPOVER_H - 12);
      popoverStyle = { top, left, width };
      arrowStyle = {
        left: -6,
        top: clamp(targetCenterY - top - 6, 20, ESTIMATED_POPOVER_H - 32),
        borderBottomWidth: 1,
        borderLeftWidth: 1,
      };
    } else {
      const left = clamp(rect.left - SPOTLIGHT_PAD - POPOVER_MARGIN - width, 12, viewportW - width - 12);
      const top = clamp(targetCenterY - ESTIMATED_POPOVER_H / 2, 12, viewportH - ESTIMATED_POPOVER_H - 12);
      popoverStyle = { top, left, width };
      arrowStyle = {
        right: -6,
        top: clamp(targetCenterY - top - 6, 20, ESTIMATED_POPOVER_H - 32),
        borderTopWidth: 1,
        borderRightWidth: 1,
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
      {/* Screen-reader live announcement for step changes */}
      <div className="sr-only" aria-live="polite">
        {completed
          ? "Tour complete."
          : `Step ${stepIndex + 1} of ${total}: ${step.title}`}
      </div>

      {/* Dimmed backdrop with spotlight cutout + animated accent glow ring */}
      {!completed && rect ? (
        <div
          aria-hidden
          onClick={onSkip}
          className="fixed inset-0 cursor-default"
          style={{ background: "transparent" }}
        >
          <div
            className="lab-tour-spotlight pointer-events-none fixed rounded-sm border-2 border-accent transition-all duration-200 motion-reduce:transition-none"
            style={{
              top: Math.max(0, rect.top - SPOTLIGHT_PAD),
              left: Math.max(0, rect.left - SPOTLIGHT_PAD),
              width: Math.min(viewportW, rect.width + SPOTLIGHT_PAD * 2),
              height: Math.min(viewportH, rect.height + SPOTLIGHT_PAD * 2),
            }}
          />
        </div>
      ) : (
        <div aria-hidden onClick={onSkip} className="fixed inset-0 bg-[#080b0f]/75" />
      )}

      {/* Explanatory popover (or bottom sheet on < 640px) */}
      <div
        ref={popoverRef}
        tabIndex={-1}
        data-placement={placement}
        className={`fixed z-[91] max-h-[85vh] overflow-y-auto border border-accent/70 bg-surface p-5 shadow-2xl outline-none transition-[top,left] duration-150 motion-reduce:transition-none ${
          placement === "sheet" ? "rounded-t-md" : "rounded-sm"
        }`}
        style={popoverStyle}
      >
        {arrowStyle ? (
          <span
            aria-hidden
            className="pointer-events-none absolute h-3 w-3 rotate-45 border-accent/70 bg-surface"
            style={arrowStyle}
          />
        ) : null}

        {completed ? (
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-accent">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <h2 id="lab-tour-title" className="text-base font-semibold text-foreground">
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
            <div className="h-1 w-full overflow-hidden bg-border">
              <div className="h-full bg-accent transition-all duration-200" style={{ width: "100%" }} />
            </div>
            <p className="text-[13px] leading-5 text-text-muted">
              Nothing in Detection Lab modifies live production rules. Reopen this walkthrough anytime from{" "}
              <strong className="text-foreground">Take a tour</strong> in the header.
            </p>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onFinish}
                className="bg-accent px-4 py-1.5 text-xs font-semibold text-[#14171a] hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-accent">
                  Step {stepIndex + 1} of {total}
                </span>
                <button
                  type="button"
                  onClick={onSkip}
                  aria-label="Exit tour"
                  className="text-text-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="h-1 w-full overflow-hidden bg-border" aria-hidden>
                <div
                  className="h-full bg-accent transition-all duration-200 motion-reduce:transition-none"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <h2 id="lab-tour-title" className="pt-0.5 text-base font-semibold leading-snug text-foreground">
                {step.title}
              </h2>
            </div>

            <p className="text-[13px] leading-relaxed text-text-muted">{step.body}</p>

            {step.tip ? (
              <div className="flex items-start gap-2 rounded-sm border border-accent/35 bg-accent/10 px-3 py-2 text-xs leading-5 text-foreground">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <div>
                  <span className="font-semibold text-accent">Try this: </span>
                  {step.tip}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <button
                type="button"
                onClick={onSkip}
                className="text-xs font-medium text-text-muted hover:text-foreground"
              >
                Skip tour
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  disabled={stepIndex === 0}
                  className="inline-flex min-h-[40px] items-center gap-1 border border-border bg-background px-2.5 text-xs text-foreground hover:border-accent disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:h-8"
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
                  className="inline-flex min-h-[40px] items-center gap-1 bg-accent px-3.5 text-xs font-semibold text-[#14171a] hover:opacity-90 sm:min-h-0 sm:h-8"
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

            <p className="text-center font-mono text-[10px] text-text-muted">
              ← → navigate · Esc close
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
