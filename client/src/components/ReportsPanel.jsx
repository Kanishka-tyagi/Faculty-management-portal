import { useEffect, useState } from "react";
import api from "../api";
import { downloadCsv, errText } from "../format";

function Tile({ label, value, tone = "slate" }) {
  const tones = { slate: "bg-slate-50 text-slate-800", amber: "bg-amber-50 text-amber-800", red: "bg-red-50 text-red-800", blue: "bg-blue-50 text-blue-800", green: "bg-green-50 text-green-800" };
  return (
    <div className={`rounded-lg p-4 ${tones[tone]}`}>
      <p className="text-3xl font-semibold">{value}</p>
      <p className="text-sm opacity-80">{label}</p>
    </div>
  );
}

function Breakdown({ title, data }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-600">{title}</h3>
      <ul className="space-y-1 text-sm">
        {Object.entries(data).map(([k, v]) => (
          <li key={k} className="flex justify-between"><span>{k.replace("_", " ").toLowerCase()}</span><b>{v}</b></li>
        ))}
      </ul>
    </div>
  );
}

const COLUMNS = [
  { key: "name", label: "Faculty" }, { key: "department", label: "Department" },
  { key: "leaves_approved", label: "Approved leaves" }, { key: "leave_days", label: "Leave days" },
  { key: "lectures_missed", label: "Lectures missed" }, { key: "duties_covered", label: "Duties covered" },
  { key: "owes_total", label: "Owes (lectures)" }, { key: "owed_to_them", label: "Owed to them (lectures)" },
];

export default function ReportsPanel() {
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/api/reports/summary").then((r) => setSummary(r.data)).catch((e) => setError(errText(e)));
  }, []);
  useEffect(() => {
    if (from && to && from > to) { setError("The From date cannot be after the To date."); return; }
    setError("");
    api.get("/api/reports/faculty-workload", { params: { ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) } })
      .then((r) => setRows(r.data)).catch((e) => setError(errText(e)));
  }, [from, to]);

  const a = summary?.attention;
  return (
    <div className="space-y-4">
      {error && <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      <div className="rounded-xl bg-white p-5 shadow">
        <h2 className="mb-3 font-semibold">Needs attention</h2>
        {!a ? <p className="text-sm text-slate-500">Loading...</p> : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Tile label="Pending leave requests" value={a.pending_leaves} tone={a.pending_leaves ? "amber" : "slate"} />
            <Tile label="Substitutions to confirm" value={a.proposed_substitutions} tone={a.proposed_substitutions ? "amber" : "slate"} />
            <Tile label="Lectures with no substitute" value={a.unassigned_substitutions} tone={a.unassigned_substitutions ? "red" : "slate"} />
            <Tile label="Open student queries" value={a.open_queries} tone={a.open_queries ? "blue" : "slate"} />
            <Tile label="Upcoming approved leaves" value={a.upcoming_approved_leaves} tone="green" />
          </div>
        )}
      </div>

      {summary && (
        <div className="rounded-xl bg-white p-5 shadow">
          <h2 className="mb-3 font-semibold">Overview</h2>
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
            <Breakdown title="Users" data={summary.users} />
            <Breakdown title="Leave requests" data={summary.leaves} />
            <Breakdown title="Substitutions" data={summary.substitutions} />
            <Breakdown title="Queries by status" data={summary.queries} />
            <Breakdown title="Queries by category" data={summary.query_categories} />
          </div>
        </div>
      )}

      <div className="rounded-xl bg-white p-5 shadow">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Faculty workload</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="text-slate-500">From</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded border border-slate-300 px-2 py-1" />
            <label className="text-slate-500">To</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded border border-slate-300 px-2 py-1" />
            {(from || to) && <button onClick={() => { setFrom(""); setTo(""); }} className="rounded bg-slate-100 px-3 py-1">Clear</button>}
            <button onClick={() => downloadCsv("faculty-workload.csv", COLUMNS, rows)} disabled={!rows.length}
              className="rounded bg-indigo-600 px-3 py-1 font-medium text-white disabled:opacity-50">Download CSV</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-slate-500">
              <tr>{COLUMNS.map((c) => <th key={c.key} className={`py-2 pr-3 ${c.key === "name" || c.key === "department" ? "" : "text-right"}`}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.faculty_id} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="pr-3">{r.department || "-"}</td>
                  {COLUMNS.slice(2).map((c) => <td key={c.key} className="pr-3 text-right">{r[c.key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">Dates filter leaves and substitutions. The owes columns are the all-time payback balance.</p>
      </div>
    </div>
  );
}
