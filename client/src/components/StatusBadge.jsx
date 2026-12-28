const COLORS = {
  // leave
  PENDING: "bg-amber-100 text-amber-800",
  APPROVED: "bg-green-100 text-green-800",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-200 text-slate-700",
  // substitutions
  PROPOSED: "bg-amber-100 text-amber-800",
  UNASSIGNED: "bg-red-100 text-red-800",
  CONFIRMED: "bg-green-100 text-green-800",
  // queries
  SUBMITTED: "bg-blue-100 text-blue-800",
  IN_PROGRESS: "bg-amber-100 text-amber-800",
  RESPONDED: "bg-green-100 text-green-800",
  CLOSED: "bg-slate-200 text-slate-700",
  WITHDRAWN: "bg-slate-200 text-slate-700",
};

export default function StatusBadge({ status }) {
  return (
    <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COLORS[status] || "bg-slate-100"}`}>
      {status.replace("_", " ")}
    </span>
  );
}
