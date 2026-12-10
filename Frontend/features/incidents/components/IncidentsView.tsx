"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  RotateCcw,
  X,
} from "lucide-react";
import {
  generateIncidentReport,
  type IncidentSummary,
} from "@/features/incidents";
import { useLatestIncident } from "@/features/incidents/hooks";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SeverityBadge } from "@/components/ui/SeverityBadge";
import { Skeleton } from "@/components/ui/Skeleton";

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return "Not available";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function collectRecommendations(incident: IncidentSummary): string[] {
  const items: string[] = [];
  if (incident.recommendation?.trim()) items.push(incident.recommendation.trim());

  const evidence = asRecord(incident.evidence);
  const raw = evidence?.recommendation ?? evidence?.recommendations ?? evidence?.response_recommendation;
  if (Array.isArray(raw)) items.push(...raw.map(String).filter(Boolean));
  if (typeof raw === "string" && raw.trim()) items.push(raw.trim());

  return [...new Set(items)];
}

function getAttackSteps(incident: IncidentSummary | null): Array<{ title: string; detail: string }> {
  if (!incident?.attack_chain) return [];

  if (Array.isArray(incident.attack_chain)) {
    return incident.attack_chain.map((step, index) => ({
      title: `Stage ${index + 1}`,
      detail: stringifyValue(step),
    }));
  }

  return Object.entries(incident.attack_chain).map(([key, value]) => ({
    title: key.replace(/_/g, " "),
    detail: stringifyValue(value),
  }));
}

function getSuspicion(incident: IncidentSummary | null) {
  if (!incident) {
    return {
      label: "Unknown",
      tone: "text-text-muted",
      cardTone: "cyan" as const,
      reason: "No incident data available.",
    };
  }

  const severity = incident.severity?.toUpperCase();
  const suspicious = ["CRITICAL", "HIGH", "MEDIUM"].includes(severity) || incident.risk_score >= 50;

  return {
    label: suspicious ? "Suspicious Activity" : "Not Suspicious",
    tone: suspicious ? "text-severity-critical" : "text-severity-low",
    cardTone: suspicious ? "red" as const : "green" as const,
    reason: `Classified from backend severity ${incident.severity} and risk score ${incident.risk_score}/100.`,
  };
}

function buildAnalystSummary(incident: IncidentSummary): string {
  const parts = [
    incident.ai_summary || incident.description,
    incident.attack_type ? `Threat type: ${incident.attack_type}.` : null,
    `Priority is ${incident.severity} with risk score ${incident.risk_score}/100 and status ${incident.status ?? "unknown"}.`,
  ];

  const evidence = asRecord(incident.evidence);
  if (evidence?.events_analyzed) {
    parts.push(`Backend evidence indicates ${String(evidence.events_analyzed)} related event records were analyzed.`);
  }

  if (incident.attack_chain) {
    parts.push("Progression is represented in the backend attack/action sequence shown beside this summary.");
  }

  return parts.filter(Boolean).join("\n\n");
}

function summarizeEvidence(value: unknown): string[] {
  const record = asRecord(value);
  if (!record) return [stringifyValue(value)];

  const rows: string[] = [];
  for (const [key, item] of Object.entries(record).slice(0, 5)) {
    const label = key.replace(/_/g, " ").toUpperCase();
    const valueText = Array.isArray(item) ? `${item.length} item(s)` : stringifyValue(item);
    rows.push(`${label}: ${valueText}`);
  }

  return rows.length ? rows : ["No concise evidence fields available."];
}

export default function ResponseOutcome() {
  const { incident, isLoading, error: loadError, refresh: loadIncident } = useLatestIncident();
  const [downloaded, setDownloaded] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [showEvidence, setShowEvidence] = useState(false);

  const attackSteps = useMemo(() => getAttackSteps(incident), [incident]);
  const suspicion = useMemo(() => getSuspicion(incident), [incident]);
  const recommendations = useMemo(() => incident ? collectRecommendations(incident) : [], [incident]);
  const evidenceValue = incident?.evidence ?? incident?.incident_metadata;
  const evidenceSummary = useMemo(() => summarizeEvidence(evidenceValue), [evidenceValue]);

  const exportReport = async () => {
    if (!incident) return;

    setReporting(true);
    setReportError(null);

    try {
      const blob = await generateIncidentReport(incident.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sentinel-incident-${incident.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setDownloaded(true);
      setTimeout(() => setDownloaded(false), 3000);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Unable to generate incident report.");
    } finally {
      setReporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 font-sans min-h-[calc(100vh-5rem)] overflow-x-hidden">
      <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-text-muted">Latest incident returned by the Sentinel API.</p>
        </div>

        <button
          onClick={exportReport}
          disabled={reporting || !incident}
          className="flex w-full items-center justify-center gap-2 border border-accent bg-accent px-4 py-2 text-xs font-semibold text-background hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          <Download className="w-4 h-4" />
          <span>{reporting ? "GENERATING REPORT..." : downloaded ? "PDF REPORT DOWNLOADED" : "GENERATE INCIDENT REPORT"}</span>
        </button>
      </div>

      {isLoading ? (
        <div className="border border-border bg-surface p-4"><Skeleton rows={5} /></div>
      ) : loadError ? (
        <ErrorState title="Unable to load incidents" message={loadError} onRetry={loadIncident} />
      ) : !incident ? (
        <EmptyState title="No incident available" description="The incidents endpoint returned no records." />
      ) : (
        <>
          {reportError ? (
            <ErrorState title="Report generation failed" message={reportError} />
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <SummaryCard label="CLASSIFICATION" value={suspicion.label} detail={suspicion.reason} tone={suspicion.cardTone} />
            <SummaryCard label="PRIORITY" value={incident.severity} detail={`${incident.risk_score}/100 risk score`} tone="red" />
            <SummaryCard label="STATUS" value={incident.status ?? "Unknown"} detail="Incident lifecycle status" tone="cyan" />
            <SummaryCard label="EXECUTION" value="Not Executed" detail="No backend execution confirmation provided" tone="cyan" />
            <SummaryCard label="APPLICATION" value={incident.application_id} detail={incident.title} tone="green" />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 flex-1">
            <section className="xl:col-span-7 pane flex flex-col overflow-hidden min-w-0">
              <div className="pane-header px-4 py-2.5 flex items-center justify-between border-b border-border">
                <div className="flex items-center gap-2">
                  <Brain className="w-4 h-4 text-[#c7a6ff]" />
                  <span className="font-sans text-xs font-bold text-foreground tracking-wider">AI RESPONSE SUMMARY</span>
                </div>
                <span className={`font-sans text-[10px] font-bold ${suspicion.tone}`}>
                  {suspicion.label.toUpperCase()}
                </span>
              </div>

              <div className="p-4 bg-background flex flex-col gap-3 flex-1">
                <div className="border border-border bg-surface p-4">
                  <p className="font-sans text-[10px] font-bold text-text-muted tracking-wider">WHAT HAPPENED / WHY IT MATTERS</p>
                  <p className="mt-3 text-sm leading-6 text-foreground whitespace-pre-wrap break-words">
                    {buildAnalystSummary(incident)}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <InfoBlock label="WHY CLASSIFIED THIS WAY" value={suspicion.reason} />
                  <InfoBlock
                    label="LIKELY IMPACT"
                    value={incident.attack_type ? `${incident.attack_type} activity with ${incident.severity} priority based on backend risk scoring.` : "Impact details are not available in the backend incident payload."}
                  />
                </div>

                <div className="border border-border bg-surface p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-sans text-[10px] font-bold text-text-muted tracking-wider">RECOMMENDED ACTIONS</p>
                    <span className="font-sans text-[10px] text-text-muted">RECOMMENDED ONLY</span>
                  </div>
                  {recommendations.length ? (
                    <ul className="mt-3 space-y-2">
                      {recommendations.map((item, index) => (
                        <li key={`${item}-${index}`} className="border border-border bg-background p-2.5 text-xs leading-5 text-foreground">
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-xs leading-5 text-text-muted">
                      No backend recommendation was provided for this incident.
                    </p>
                  )}
                </div>
              </div>
            </section>

            <aside className="xl:col-span-5 flex flex-col gap-3 min-w-0">
              <section className="pane overflow-hidden">
                <div className="pane-header px-4 py-2.5 flex items-center justify-between border-b border-border">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-severity-medium" />
                    <span className="font-sans text-xs font-bold text-foreground tracking-wider">ATTACK / ACTION SEQUENCE</span>
                  </div>
                  <span className="font-sans text-[10px] text-text-muted">{attackSteps.length} STEP(S)</span>
                </div>
                <div className="p-3 bg-background">
                  {attackSteps.length > 0 ? (
                    <div className="space-y-2">
                      {attackSteps.slice(0, 6).map((step, index) => {
                        const open = expandedStep === index;
                        return (
                          <button
                            type="button"
                            key={`${step.title}-${index}`}
                            onClick={() => setExpandedStep(open ? null : index)}
                            className="w-full text-left border border-border bg-surface p-2.5 hover:border-accent/60 focus:outline-none focus:border-accent"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {open ? <ChevronDown className="w-3.5 h-3.5 text-accent shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-text-muted shrink-0" />}
                              <span className="font-sans text-[10px] text-accent shrink-0">STEP {index + 1}</span>
                              <span className="font-sans text-[11px] text-foreground truncate">{step.title}</span>
                            </span>
                            {open ? (
                              <span className="mt-2 block font-sans text-[11px] leading-5 text-foreground whitespace-pre-wrap break-words">
                                {step.detail}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                      {attackSteps.length > 6 ? (
                        <p className="font-sans text-[10px] text-text-muted px-1">
                          {attackSteps.length - 6} additional backend step(s) available in full evidence.
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-text-muted">No attack sequence available.</p>
                  )}
                </div>
              </section>

              <section className="pane overflow-hidden">
                <div className="pane-header px-4 py-2.5 flex items-center justify-between border-b border-border">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-severity-low" />
                    <span className="font-sans text-xs font-bold text-foreground tracking-wider">BACKEND EVIDENCE</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEvidence(true)}
                    className="font-sans text-[10px] text-accent hover:text-accent focus:outline-none focus:text-accent"
                  >
                    VIEW FULL EVIDENCE
                  </button>
                </div>
                <div className="p-3 bg-background space-y-2">
                  {evidenceSummary.map((row, index) => (
                    <p key={`${row}-${index}`} className="border border-border bg-surface p-2 font-sans text-[11px] leading-5 text-foreground break-words">
                      {row}
                    </p>
                  ))}
                </div>
              </section>

              <Link
                href="/"
                className="bg-surface border border-border hover:border-accent text-foreground hover:text-accent font-sans text-xs font-bold py-2 rounded text-center transition-all flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4 text-accent" />
                RETURN TO COMMAND HUD
              </Link>
            </aside>
          </div>

          {showEvidence ? (
            <div className="fixed inset-0 z-50 bg-black/70 p-4 flex justify-end" role="dialog" aria-modal="true" aria-label="Full backend evidence">
              <div className="pane w-full max-w-3xl h-full bg-background flex flex-col overflow-hidden">
                <div className="pane-header px-4 py-3 flex items-center justify-between border-b border-border">
                  <span className="font-sans text-xs font-bold text-foreground tracking-wider">FULL BACKEND EVIDENCE</span>
                  <button
                    type="button"
                    onClick={() => setShowEvidence(false)}
                    className="p-1 text-text-muted hover:text-accent focus:outline-none focus:text-accent"
                    aria-label="Close evidence drawer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <pre className="flex-1 overflow-auto p-4 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-foreground">
                  {stringifyValue(evidenceValue)}
                </pre>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border bg-surface p-3 min-w-0">
      <p className="font-sans text-[10px] font-bold text-text-muted tracking-wider">{label}</p>
      <p className="mt-2 text-xs leading-5 text-foreground break-words">{value}</p>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  tone: "cyan" | "green" | "red";
}) {
  const borderColor = tone === "green" ? "border-l-[#3fb950]" : tone === "red" ? "border-l-[#f85149]" : "border-l-[#2ac4c0]";
  const textColor = tone === "green" ? "text-severity-low" : tone === "red" ? "text-severity-critical" : "text-accent";

  return (
    <div className={`pane p-3 flex flex-col gap-1 border-l-4 min-w-0 ${borderColor}`}>
      <span className="font-sans text-[10px] text-text-muted font-bold">{label}</span>
      {label === "PRIORITY" ? <SeverityBadge severity={value} /> : <span className={`font-sans text-base font-bold truncate ${textColor}`} title={value}>{value}</span>}
      <span className="font-sans text-[10px] text-foreground line-clamp-2" title={detail}>
        {detail}
      </span>
    </div>
  );
}
