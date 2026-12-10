"use client";

import { useMemo, useState } from "react";
import {
  LogDetailsDrawer,
  LogsFilters,
  LogsHeader,
  LogsPagination,
  LogsTable,
} from "@/features/logs/components";
import {
  defaultLogFilters,
  filterLogs,
  getFilterOptions,
  type LogFilters,
  type LogRecord,
} from "@/features/logs";
import { useEventLogs } from "@/features/logs/hooks";
import { ErrorState } from "@/components/ui/ErrorState";

const pageSize = 5;
export default function LogsPage() {
  const [filters, setFilters] = useState<LogFilters>(defaultLogFilters);
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<LogRecord | null>(null);
  const [copied, setCopied] = useState(false);
  const { logs, isLoading, error, lastUpdated, refresh, setError } = useEventLogs();

  const options = useMemo(() => getFilterOptions(logs), [logs]);
  const filteredLogs = useMemo(() => filterLogs(logs, filters), [logs, filters]);
  const pageCount = Math.ceil(filteredLogs.length / pageSize);
  const visibleLogs = filteredLogs.slice((page - 1) * pageSize, page * pageSize);

  const updateFilters = (nextFilters: LogFilters) => {
    setFilters(nextFilters);
    setPage(1);
    setError(null);
  };

  const copyRawLog = async (log: LogRecord) => {
    await navigator.clipboard.writeText(JSON.stringify(log.raw, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex flex-col gap-3 font-sans min-h-[calc(100vh-5rem)]">
      <LogsHeader
        isLoading={isLoading}
        lastUpdated={lastUpdated}
        onRefresh={refresh}
      />

      <LogsFilters
        filters={filters}
        applications={options.applications}
        events={options.events}
        onChange={updateFilters}
      />

      {error && logs.length === 0 ? (
        <ErrorState title="Logs API error" message={error} onRetry={refresh} />
      ) : null}

      {!error || logs.length > 0 ? (
        <LogsTable logs={visibleLogs} isLoading={isLoading} onSelect={setSelectedLog} />
      ) : null}

      {error && logs.length > 0 ? (
        <ErrorState title="Refresh failed; showing the last successful results" message={error} onRetry={refresh} />
      ) : null}

      <LogsPagination
        page={page}
        pageCount={pageCount}
        total={filteredLogs.length}
        pageSize={pageSize}
        onPageChange={(nextPage) => setPage(Math.min(Math.max(nextPage, 1), Math.max(pageCount, 1)))}
      />

      <LogDetailsDrawer
        log={selectedLog}
        copied={copied}
        onCopy={copyRawLog}
        onClose={() => {
          setSelectedLog(null);
          setCopied(false);
        }}
      />
    </div>
  );
}
