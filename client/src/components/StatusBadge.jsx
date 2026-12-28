const CONFIG = {
  // leave
  PENDING: { cls: "bg-amber-50 text-amber-800 ring-amber-200/80", dot: "bg-amber-500", label: "Pending" },
  APPROVED: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-200/80", dot: "bg-emerald-500", label: "Approved" },
  REJECTED: { cls: "bg-rose-50 text-rose-800 ring-rose-200/80", dot: "bg-rose-500", label: "Rejected" },
  CANCELLED: { cls: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400", label: "Cancelled" },
  // substitutions
  PROPOSED: { cls: "bg-amber-50 text-amber-800 ring-amber-200/80", dot: "bg-amber-500", label: "Proposed" },
  UNASSIGNED: { cls: "bg-rose-50 text-rose-800 ring-rose-200/80", dot: "bg-rose-500", label: "Unassigned" },
  CONFIRMED: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-200/80", dot: "bg-emerald-500", label: "Confirmed" },
  // queries
  SUBMITTED: { cls: "bg-blue-50 text-blue-800 ring-blue-200/80", dot: "bg-blue-500", label: "Submitted" },
  IN_PROGRESS: { cls: "bg-amber-50 text-amber-800 ring-amber-200/80", dot: "bg-amber-500", label: "In Progress" },
  RESPONDED: { cls: "bg-emerald-50 text-emerald-800 ring-emerald-200/80", dot: "bg-emerald-500", label: "Responded" },
  CLOSED: { cls: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400", label: "Closed" },
  WITHDRAWN: { cls: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400", label: "Withdrawn" },
};

export default function StatusBadge({ status }) {
  const c = CONFIG[status] || {
    cls: "bg-slate-100 text-slate-700 ring-slate-200",
    dot: "bg-slate-400",
    label: status?.replace(/_/g, " ") || "Unknown",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset ${c.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} aria-hidden="true" />
      {c.label}
    </span>
  );
}
