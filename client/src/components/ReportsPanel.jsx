import { useEffect, useState } from "react";
import api from "../api";
import { downloadCsv, errText } from "../format";
import { DonutChart, GroupedBarChart, HorizontalBarList } from "./Charts";
import { Alert, EmptyState, LoadingRows, StatCard } from "./UiPrimitives";
import {
  IconAlertTriangle,
  IconBarChart,
  IconCalendar,
  IconClock,
  IconDownload,
  IconMessage,
  IconSwap,
} from "./Icons";

const COLUMNS = [
  { key: "name", label: "Faculty" },
  { key: "department", label: "Department" },
  { key: "leaves_approved", label: "Approved leaves" },
  { key: "leave_days", label: "Leave days" },
  { key: "lectures_missed", label: "Lectures missed" },
  { key: "duties_covered", label: "Duties covered" },
  { key: "owes_total", label: "Owes" },
  { key: "owed_to_them", label: "Owed to them" },
];

export default function ReportsPanel() {
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [loadingRows, setLoadingRows] = useState(true);

  useEffect(() => {
    api
      .get("/api/reports/summary")
      .then((r) => setSummary(r.data))
      .catch((e) => setError(errText(e)));
  }, []);

  useEffect(() => {
    if (from && to && from > to) return;
    let active = true;
    api
      .get("/api/reports/faculty-workload", {
        params: { ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) },
      })
      .then((r) => {
        if (active) {
          setRows(r.data);
          setError("");
        }
      })
      .catch((e) => {
        if (active) setError(errText(e));
      })
      .finally(() => {
        if (active) setLoadingRows(false);
      });
    return () => { active = false; };
  }, [from, to]);

  const dateError = from && to && from > to ? "The From date cannot be after the To date." : "";
  const shownError = dateError || error;

  const a = summary?.attention;

  const userData = summary
    ? [
        { label: "Faculty", value: summary.users.FACULTY || 0, color: "#0D9488" },
        { label: "Students", value: summary.users.STUDENT || 0, color: "#2563EB" },
        { label: "HOD / Admin", value: summary.users.HOD || 0, color: "#0F1F3D" },
      ]
    : [];

  const leaveData = summary
    ? [
        { label: "Approved", value: summary.leaves.APPROVED || 0, color: "#10B981" },
        { label: "Pending", value: summary.leaves.PENDING || 0, color: "#F59E0B" },
        { label: "Rejected", value: summary.leaves.REJECTED || 0, color: "#EF4444" },
        { label: "Cancelled", value: summary.leaves.CANCELLED || 0, color: "#94A3B8" },
      ]
    : [];

  const subData = summary
    ? [
        { label: "Confirmed", value: summary.substitutions.CONFIRMED || 0, color: "#0D9488" },
        { label: "Proposed", value: summary.substitutions.PROPOSED || 0, color: "#F59E0B" },
        { label: "Unassigned", value: summary.substitutions.UNASSIGNED || 0, color: "#EF4444" },
        { label: "Cancelled", value: summary.substitutions.CANCELLED || 0, color: "#CBD5E1" },
      ]
    : [];

  const queryStatusBars = summary
    ? Object.entries(summary.queries || {}).map(([k, v]) => {
        const colors = {
          SUBMITTED: "#3B82F6",
          IN_PROGRESS: "#F59E0B",
          RESPONDED: "#10B981",
          CLOSED: "#64748B",
          WITHDRAWN: "#94A3B8",
        };
        return { label: k.replace(/_/g, " ").toLowerCase(), value: v, color: colors[k] || "#2563EB" };
      })
    : [];

  const categoryBars = summary
    ? Object.entries(summary.query_categories || {}).map(([label, value], i) => {
        const palette = ["#1D4ED8", "#0D9488", "#0F1F3D", "#3B82F6", "#64748B", "#F59E0B"];
        return { label, value, color: palette[i % palette.length] };
      })
    : [];

  return (
    <div className="space-y-6">
      {shownError && <Alert type="error" onDismiss={() => setError("")}>{shownError}</Alert>}

      {/* Needs Attention Strip */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">Needs attention</h2>
            <p className="text-xs text-slate-500">Live counts requiring administrative awareness</p>
          </div>
        </div>
        {!a ? (
          <div className="portal-card"><LoadingRows count={2} /></div>
        ) : (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard
              label="Pending leaves"
              value={a.pending_leaves}
              tone={a.pending_leaves ? "amber" : "slate"}
              icon={<IconClock size={19} />}
            />
            <StatCard
              label="To confirm"
              value={a.proposed_substitutions}
              tone={a.proposed_substitutions ? "amber" : "slate"}
              icon={<IconSwap size={19} />}
            />
            <StatCard
              label="No substitute"
              value={a.unassigned_substitutions}
              tone={a.unassigned_substitutions ? "rose" : "slate"}
              icon={<IconAlertTriangle size={19} />}
            />
            <StatCard
              label="Open queries"
              value={a.open_queries}
              tone={a.open_queries ? "royal" : "slate"}
              icon={<IconMessage size={19} />}
            />
            <StatCard
              label="Upcoming leaves"
              value={a.upcoming_approved_leaves}
              tone="emerald"
              icon={<IconCalendar size={19} />}
            />
          </div>
        )}
      </div>

      {/* Visual Breakdown Grid */}
      {summary && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <div className="portal-card p-5">
            <h3 className="mb-4 font-display text-sm font-bold text-navy-900">User Distribution</h3>
            <DonutChart data={userData} centerLabel="Users" size={128} thickness={15} />
          </div>
          <div className="portal-card p-5">
            <h3 className="mb-4 font-display text-sm font-bold text-navy-900">Leave Statuses</h3>
            <DonutChart data={leaveData} centerLabel="Leaves" size={128} thickness={15} />
          </div>
          <div className="portal-card p-5">
            <h3 className="mb-4 font-display text-sm font-bold text-navy-900">Substitutions</h3>
            <DonutChart data={subData} centerLabel="Slots" size={128} thickness={15} />
          </div>
          <div className="portal-card p-5 md:col-span-1 xl:col-span-1">
            <h3 className="mb-4 font-display text-sm font-bold text-navy-900">Queries by Status</h3>
            <HorizontalBarList items={queryStatusBars} emptyText="No query data yet." />
          </div>
          <div className="portal-card p-5 md:col-span-1 xl:col-span-2">
            <h3 className="mb-4 font-display text-sm font-bold text-navy-900">Queries by Category</h3>
            <HorizontalBarList items={categoryBars} emptyText="No category data yet." />
          </div>
        </div>
      )}

      {/* Faculty Workload Chart + Exportable Table */}
      <div className="portal-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900/5 text-navy-900">
              <IconBarChart size={18} />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-navy-900">Faculty workload report</h2>
              <p className="text-xs text-slate-500">
                Dates filter leaves and substitutions. Owes columns show all-time payback balance.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => downloadCsv("faculty-workload.csv", COLUMNS, rows)}
            disabled={!rows.length}
            className="btn-navy py-1.5 text-xs"
          >
            <IconDownload size={14} />
            Download CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-xs">
          <label className="font-medium text-slate-500">From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="portal-input w-auto py-1.5 text-xs tabular-nums"
          />
          <label className="ml-1 font-medium text-slate-500">To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="portal-input w-auto py-1.5 text-xs tabular-nums"
          />
          {(from || to) && (
            <button
              type="button"
              onClick={() => { setFrom(""); setTo(""); }}
              className="btn-secondary ml-1 px-3 py-1.5 text-xs"
            >
              Clear
            </button>
          )}
        </div>

        {/* Comparison Chart */}
        {!loadingRows && rows.length > 0 && (
          <div className="border-b border-slate-100 px-5 py-4">
            <GroupedBarChart
              data={rows}
              seriesA={{ key: "lectures_missed", label: "Lectures missed", color: "#1E3A6D" }}
              seriesB={{ key: "duties_covered", label: "Duties covered", color: "#0D9488" }}
            />
          </div>
        )}

        {/* Data Table */}
        {loadingRows ? (
          <LoadingRows count={4} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<IconBarChart size={24} />}
            title="No workload records"
            description="No faculty records were found for the selected date range."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="portal-table">
              <thead>
                <tr>
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      className={c.key === "name" || c.key === "department" ? "" : "text-right"}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.faculty_id} className="hover:bg-slate-50/70">
                    <td className="font-semibold text-slate-800 whitespace-nowrap">{r.name}</td>
                    <td className="text-slate-600">{r.department || <span className="text-slate-300">—</span>}</td>
                    {COLUMNS.slice(2).map((c) => (
                      <td key={c.key} className="text-right font-medium tabular-nums text-slate-700">
                        {r[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
