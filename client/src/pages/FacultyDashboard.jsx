import { useCallback, useEffect, useState } from "react";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import DutiesCard from "../components/DutiesCard";
import BalancesCard from "../components/BalancesCard";
import QueriesPanel from "../components/QueriesPanel";
import CalendarPanel from "../components/CalendarPanel";
import TimetableManager from "../components/TimetableManager";
import ConfirmDialog from "../components/ConfirmDialog";
import { Alert, EmptyState, LoadingRows, StatCard } from "../components/UiPrimitives";
import { useAuth } from "../auth/AuthContext";
import api from "../api";
import {
  IconArrowRight,
  IconCalendar,
  IconCalendarClock,
  IconCheckCircle,
  IconClock,
  IconDashboard,
  IconGrid,
  IconMessage,
  IconScale,
  IconSend,
  IconSwap,
} from "../components/Icons";

const today = () => new Date().toISOString().slice(0, 10);

function errorText(err) {
  const d = err.response?.data?.detail;
  if (!err.response) return "Cannot reach the server.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x.msg.replace("Value error, ", "")).join(". ");
  return "Something went wrong.";
}

const VIEW_META = {
  overview: { title: "Faculty Dashboard", subtitle: "Overview of your leave requests, substitution duties, and student queries" },
  timetable: { title: "My Timetable", subtitle: "Your assigned weekly and daily lecture schedule" },
  leaves: { title: "Leave Management", subtitle: "Apply for leave and track approval decisions" },
  duties: { title: "Substitution Duties & Balance", subtitle: "View upcoming cover lectures and payback balances" },
  calendar: { title: "Academic Calendar", subtitle: "Upcoming holidays, exams, meetings, and deadlines" },
  queries: { title: "Student Queries", subtitle: "Respond to academic questions addressed to you" },
};

export default function FacultyDashboard() {
  const { user } = useAuth();
  const [view, setView] = useState("overview");
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(true);
  const [duties, setDuties] = useState([]);
  const [balances, setBalances] = useState([]);
  const [queryCount, setQueryCount] = useState(0);
  const [form, setForm] = useState({ start_date: "", end_date: "", reason: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [openQuery, setOpenQuery] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const loadLeaves = useCallback(async () => {
    setLeavesLoading(true);
    try {
      const { data } = await api.get("/api/leaves");
      setLeaves(data);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLeavesLoading(false);
    }
  }, []);

  const loadSummaryData = useCallback(() => {
    api.get("/api/substitutions/my-duties").then((r) => setDuties(r.data)).catch(() => {});
    api.get("/api/balances").then((r) => setBalances(r.data)).catch(() => {});
    api
      .get("/api/queries")
      .then((r) => setQueryCount(r.data.filter((q) => q.status === "SUBMITTED" || q.status === "IN_PROGRESS").length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadLeaves();
      loadSummaryData();
    }, 0);
    return () => clearTimeout(t);
  }, [loadLeaves, loadSummaryData]);

  async function cancelLeave() {
    setError(""); setSuccess(""); setLoading(true);
    try {
      await api.post(`/api/leaves/${cancelTarget.id}/cancel`);
      setSuccess("Your leave request was cancelled.");
      loadLeaves();
    } catch (err) {
      setError(errorText(err));
      loadLeaves();
    } finally {
      setLoading(false);
      setCancelTarget(null);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(""); setSuccess("");
    if (!form.start_date || !form.end_date || form.reason.trim().length < 5) {
      setError("Please fill start date, end date and a reason (at least 5 characters).");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("End date cannot be before start date.");
      return;
    }
    setLoading(true);
    try {
      await api.post("/api/leaves", form);
      setSuccess("Leave request submitted. The HOD has been notified.");
      setForm({ start_date: "", end_date: "", reason: "" });
      loadLeaves();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }

  const pendingLeaves = leaves.filter((l) => l.status === "PENDING").length;
  const approvedLeaves = leaves.filter((l) => l.status === "APPROVED").length;
  const owedByMe = balances
    .filter((b) => b.owed_by_id === user?.id)
    .reduce((s, b) => s + b.count, 0);
  const owedToMe = balances
    .filter((b) => b.owed_to_id === user?.id)
    .reduce((s, b) => s + b.count, 0);

  const navItems = [
    { key: "overview", label: "Overview", icon: <IconDashboard size={18} /> },
    { key: "timetable", label: "My Timetable", icon: <IconGrid size={18} /> },
    {
      key: "leaves",
      label: "Leave Management",
      icon: <IconCalendarClock size={18} />,
      badge: pendingLeaves,
      badgeTone: "amber",
    },
    {
      key: "duties",
      label: "Substitutions",
      icon: <IconSwap size={18} />,
      badge: duties.length,
      badgeTone: "amber",
    },
    {
      key: "calendar",
      label: "Calendar",
      icon: <IconCalendar size={18} />,
    },
    {
      key: "queries",
      label: "Student Queries",
      icon: <IconMessage size={18} />,
      badge: queryCount,
      badgeTone: "amber",
    },
  ];

  const meta = VIEW_META[view] || VIEW_META.overview;

  function handleNotification(n) {
    if (n.type.startsWith("QUERY_")) {
      setView("queries");
      setOpenQuery(n.ref_id);
    } else if (n.type.startsWith("SUBSTITUTION_")) {
      setView("duties");
    } else if (n.type.startsWith("LEAVE_")) {
      setView("leaves");
    }
  }

  const leaveHistoryCard = (
    <div className="portal-card flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-display text-sm font-bold text-navy-900">My leave history</h2>
          <p className="text-xs text-slate-500">All submitted leave applications and decisions</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
          {leaves.length}
        </span>
      </div>
      {leavesLoading ? (
        <LoadingRows count={4} />
      ) : leaves.length === 0 ? (
        <EmptyState
          icon={<IconCalendar size={22} />}
          title="No leave requests yet"
          description="Submit your first leave application using the form."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="portal-table">
            <thead>
              <tr>
                <th>Dates</th>
                <th>Reason</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {leaves.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap font-medium text-slate-800 tabular-nums">
                    {l.start_date} <span className="text-slate-400">→</span> {l.end_date}
                  </td>
                  <td>
                    <p className="max-w-xs text-slate-700">{l.reason}</p>
                    {l.decision_note && (
                      <p className="mt-1 rounded-md bg-slate-50 px-2 py-0.5 text-xs text-slate-500">
                        <span className="font-semibold text-slate-600">HOD:</span> {l.decision_note}
                      </p>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={l.status} />
                  </td>
                  <td className="text-right whitespace-nowrap">
                    {l.status === "PENDING" ? (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(l)}
                        className="btn-danger-outline"
                      >
                        Cancel
                      </button>
                    ) : (
                      <span className="text-xs text-slate-300">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  const leaveFormCard = (
    <form onSubmit={submit} className="portal-card p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
          <IconCalendarClock size={18} />
        </div>
        <div>
          <h2 className="font-display text-sm font-bold text-navy-900">Apply for leave</h2>
          <p className="text-xs text-slate-500">Requests are sent directly to your HOD</p>
        </div>
      </div>

      {error && <div className="mb-4"><Alert type="error" onDismiss={() => setError("")}>{error}</Alert></div>}
      {success && <div className="mb-4"><Alert type="success" onDismiss={() => setSuccess("")}>{success}</Alert></div>}

      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="portal-label">From date</label>
            <input
              type="date"
              min={today()}
              value={form.start_date}
              onChange={set("start_date")}
              className="portal-input tabular-nums"
            />
          </div>
          <div>
            <label className="portal-label">To date</label>
            <input
              type="date"
              min={form.start_date || today()}
              value={form.end_date}
              onChange={set("end_date")}
              className="portal-input tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="portal-label">Reason for leave</label>
          <textarea
            rows={4}
            maxLength={500}
            value={form.reason}
            onChange={set("reason")}
            placeholder="Briefly state the reason for your leave request..."
            className="portal-input resize-none"
          />
          <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">{form.reason.length}/500</p>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          <IconSend size={15} />
          {loading ? "Submitting..." : "Submit leave request"}
        </button>
      </div>
    </form>
  );

  return (
    <Layout
      title={meta.title}
      subtitle={meta.subtitle}
      navItems={navItems}
      activeNav={view}
      onNavChange={setView}
      onNotificationClick={handleNotification}
    >
      {view === "overview" && (
        <div className="space-y-6">
          {/* Welcome Banner */}
          <div className="portal-card overflow-hidden border-navy-800/10 bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 p-6 text-white sm:p-7">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
                  Faculty Workspace
                </p>
                <h2 className="mt-1 font-display text-xl font-bold tracking-tight sm:text-2xl">
                  Welcome back, {user?.name}
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Manage your leave applications, upcoming substitution duties, and student queries.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setView("leaves")}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-navy-900 shadow-sm transition-colors hover:bg-slate-100"
                >
                  <IconCalendarClock size={16} />
                  Apply for leave
                </button>
                <button
                  type="button"
                  onClick={() => setView("queries")}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20"
                >
                  <IconMessage size={16} />
                  View queries
                </button>
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Pending Leaves"
              value={pendingLeaves}
              hint={`${approvedLeaves} approved total`}
              tone={pendingLeaves > 0 ? "amber" : "slate"}
              icon={<IconClock size={20} />}
              onClick={() => setView("leaves")}
            />
            <StatCard
              label="Upcoming Duties"
              value={duties.length}
              hint="Lectures to cover"
              tone={duties.length > 0 ? "teal" : "slate"}
              icon={<IconSwap size={20} />}
              onClick={() => setView("duties")}
            />
            <StatCard
              label="Lecture Balance"
              value={owedToMe - owedByMe > 0 ? `+${owedToMe - owedByMe}` : `${owedToMe - owedByMe}`}
              hint={`Owed to you: ${owedToMe} · You owe: ${owedByMe}`}
              tone={owedByMe > owedToMe ? "amber" : "emerald"}
              icon={<IconScale size={20} />}
              onClick={() => setView("duties")}
            />
            <StatCard
              label="Open Student Queries"
              value={queryCount}
              hint="Submitted or in progress"
              tone={queryCount > 0 ? "royal" : "slate"}
              icon={<IconMessage size={20} />}
              onClick={() => setView("queries")}
            />
          </div>

          {/* Duties & Balances Row */}
          <div className="grid gap-6 lg:grid-cols-2">
            <DutiesCard />
            <BalancesCard />
          </div>

          {/* Recent Leaves Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-navy-900">Recent leave requests</h3>
              <button
                type="button"
                onClick={() => setView("leaves")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:text-royal-800"
              >
                Manage all
                <IconArrowRight size={13} />
              </button>
            </div>
            {leaveHistoryCard}
          </div>
        </div>
      )}

      {view === "leaves" && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-2">{leaveFormCard}</div>
          <div className="lg:col-span-3">{leaveHistoryCard}</div>
        </div>
      )}

      {view === "duties" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <DutiesCard />
            <BalancesCard />
          </div>
          <div className="portal-card p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <IconCheckCircle size={18} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-navy-900">How substitution balance works</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Whenever you cover a lecture for an absent colleague, the system records a payback
                  credit. Future auto-suggestions prioritize faculty members who owe lectures to the
                  absent colleague to keep department workloads fair.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {view === "timetable" && <TimetableManager readOnly />}

      {view === "calendar" && <CalendarPanel readOnly />}

      {view === "queries" && (
        <QueriesPanel
          title="Student queries"
          openId={openQuery}
          onOpened={() => setOpenQuery(null)}
          onChanged={loadSummaryData}
        />
      )}

      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel this leave request?"
        message={cancelTarget && `${cancelTarget.start_date} to ${cancelTarget.end_date}. The HOD will be told, and you can apply again.`}
        confirmLabel="Yes, cancel it"
        danger
        busy={loading}
        onConfirm={cancelLeave}
        onCancel={() => setCancelTarget(null)}
      />
    </Layout>
  );
}
