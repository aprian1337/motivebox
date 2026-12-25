import React, { useState } from "react";
import { adminApi, type JobRow } from "../api.js";
import { STAGES, STATUSES, ago } from "../format.js";
import { ListState, PageTitle, Pager, messageOf, useLoad } from "../shared.js";

export const JobTable: React.FC<{
  jobs: JobRow[];
  canChange: boolean;
  showWorkspace?: boolean;
  onChanged: (job: JobRow) => void;
}> = ({ jobs, canChange, showWorkspace = true, onChanged }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (job: JobRow, action: "retry" | "cancel") => {
    setBusy(job.id);
    setError(null);
    try {
      onChanged(await adminApi.changeJob(job.id, action));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      {error ? (
        <p role="alert" className="mb-4 text-[15px] text-err">
          {error}
        </p>
      ) : null}
      <div className="con-scroll">
        <table className="mb-table">
          <thead>
            <tr>
              <th>Job</th>
              <th>State</th>
              <th>Tries</th>
              {showWorkspace ? <th>Workspace</th> : null}
              <th>Changed</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const status = STATUSES[job.status] ?? { label: job.status, tone: "" };
              const failed = job.status === "failed" || job.status === "dead_letter";
              const active = job.status === "queued" || job.status === "running";
              return (
                <tr key={job.id} className="align-top">
                  <td className="min-w-[200px] !whitespace-normal">
                    <span className="font-semibold">{STAGES[job.stage] ?? job.stage}</span>
                    {job.video_title ? (
                      <span className="block text-sm text-ink-secondary">{job.video_title}</span>
                    ) : null}
                    {failed && job.last_error ? (
                      <details className="mt-1 max-w-[56ch] text-sm">
                        <summary className="text-err">Why it failed</summary>
                        <p className="mt-1 break-words text-ink-secondary">{job.last_error}</p>
                      </details>
                    ) : null}
                  </td>
                  <td className={status.tone}>
                    {status.label}
                    {job.status === "running" ? ` ${job.progress_pct}%` : ""}
                  </td>
                  <td className="mb-mono text-sm">
                    {job.attempt}/{job.max_attempts}
                  </td>
                  {showWorkspace ? <td>{job.organization_name}</td> : null}
                  <td className="text-ink-secondary">{ago(job.updated_at)}</td>
                  <td className="text-right">
                    {canChange && (failed || active) ? (
                      <button
                        type="button"
                        className="mb-text-btn"
                        disabled={busy === job.id}
                        onClick={() => void act(job, failed ? "retry" : "cancel")}
                      >
                        {failed ? "Retry" : "Cancel"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};

const FILTERS = [
  { value: "", label: "All" },
  { value: "failed", label: "Failed" },
  { value: "running", label: "Running" },
  { value: "queued", label: "Waiting" },
];

export const JobsPage: React.FC<{ initialStatus: string; canChange: boolean }> = ({
  initialStatus,
  canChange,
}) => {
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState(0);
  const { data, setData, error, reload } = useLoad(
    () => adminApi.jobs(status, page),
    `${status}/${page}`,
    10_000
  );
  return (
    <>
      <PageTitle title="Jobs" />
      <div className="mb-filters" role="group" aria-label="Show">
        {FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            aria-pressed={status === filter.value}
            onClick={() => {
              setData(null);
              setPage(0);
              setStatus(filter.value);
            }}
          >
            {filter.label}
          </button>
        ))}
      </div>
      <ListState
        loading={!data}
        error={error}
        empty={data?.length === 0 && (status === "failed" ? "No failed jobs." : "No jobs here.")}
        onRetry={reload}
      />
      {data?.length ? (
        <JobTable
          jobs={data}
          canChange={canChange}
          onChanged={(job) => setData(data.map((j) => (j.id === job.id ? job : j)))}
        />
      ) : null}
      <Pager page={page} rows={data?.length ?? 0} onPage={setPage} />
    </>
  );
};
