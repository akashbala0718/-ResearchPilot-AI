import type { StudyContextComparison } from "../../types/api";
import { formatShortPaperId } from "../../utils/format";

interface StudyContextTableProps {
  contexts: StudyContextComparison[];
  className?: string;
}

const ROWS: Array<{
  key: keyof Omit<
    StudyContextComparison,
    "chunk_id" | "paper_id" | "paper_title" | "publication_year"
  >;
  label: string;
}> = [
  { key: "dataset_or_population", label: "Dataset / Population" },
  { key: "task", label: "Task" },
  { key: "model_or_method", label: "Model / Method" },
  { key: "metrics", label: "Metrics" },
  { key: "experimental_conditions", label: "Experimental Conditions" },
  { key: "sample_size", label: "Sample Size" },
  { key: "limitations", label: "Limitations" },
];

function renderReportedValue(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return <span className="italic text-ink-muted">Not reported</span>;
  }
  return <span className="text-ink-secondary">{trimmed}</span>;
}

export function StudyContextTable({ contexts, className = "" }: StudyContextTableProps) {
  if (!contexts || contexts.length === 0) {
    return (
      <p className="text-xs italic text-ink-muted">
        No structured study-context metadata reported for these passages.
      </p>
    );
  }

  return (
    <div className={`overflow-x-auto rounded-xl border border-border bg-surface ${className}`}>
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-border bg-surface-subtle/80">
            <th className="min-w-[150px] px-3.5 py-2.5 font-semibold text-ink-muted">
              Study Attribute
            </th>
            {contexts.map((ctx) => (
              <th key={ctx.chunk_id} className="min-w-[200px] px-3.5 py-2.5 font-semibold text-ink">
                <div className="font-serif leading-snug">
                  {ctx.paper_title || formatShortPaperId(ctx.paper_id)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] font-normal text-ink-muted">
                  {ctx.publication_year ? `${ctx.publication_year} · ` : ""}
                  {ctx.chunk_id}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {ROWS.map((row) => (
            <tr key={row.key} className="align-top">
              <th className="bg-paper/60 px-3.5 py-2 font-medium text-ink-secondary">
                {row.label}
              </th>
              {contexts.map((ctx) => (
                <td key={`${ctx.chunk_id}-${row.key}`} className="px-3.5 py-2 leading-relaxed">
                  {renderReportedValue(ctx[row.key])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
