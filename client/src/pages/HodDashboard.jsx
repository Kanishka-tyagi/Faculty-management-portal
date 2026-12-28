import { useCallback, useEffect, useState } from "react";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import ConfirmDialog from "../components/ConfirmDialog";
import SubstitutionReview from "../components/SubstitutionReview";
import TimetableManager from "../components/TimetableManager";
import QueriesPanel from "../components/QueriesPanel";
import UserManager from "../components/UserManager";
import ReportsPanel from "../components/ReportsPanel";
import FacultyDirectoryPanel from "../components/FacultyDirectoryPanel";
import CalendarPanel from "../components/CalendarPanel";
import { DonutChart, GroupedBarChart, HorizontalBarList } from "../components/Charts";
import { Alert, Avatar, EmptyState, LoadingRows, StatCard } from "../components/UiPrimitives";
import { useAuth } from "../auth/AuthContext";
import useDebounced from "../useDebounced";
import { downloadCsv, fmt } from "../format";
import api from "../api";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBarChart,
  IconBook,
  IconCalendar,
  IconCalendarClock,
  IconCheck,
  IconClock,
  IconDashboard,
  IconDownload,
  IconGrid,
  IconMessage,
  IconSearch,
  IconSwap,
  IconUsers,
  IconXCircle,
} from "../components/Icons";

const TABS = [
  { key: "PENDING", label: "Pending" },
  { key: "", label: "All requests" },
];

const VIEW_META = {
  overview: {
    title: "HOD / Admin Dashboard",
    subtitle: "Executive overview of faculty leaves, lecture substitutions, and department operations",
  },
  leaves: {
    title: "Leave Requests",
    subtitle: "Review, approve, or reject faculty leave applications",
  },
  subs: {
    title: "Lecture Substitutions",
    subtitle: "Confirm suggested substitutes and cover unassigned lectures",
  },
  tt: {
    title: "Timetable Management",
    subtitle: "Organize weekly lecture schedules and subjects",
  },
  queries: {
    title: "Student Queries",
    subtitle: "Monitor, assign, and respond to student academic queries",
  },
  users: {
    title: "User Management",
    subtitle: "Manage HOD, faculty, and student accounts and password resets",
  },
  faculty: {
    title: "Faculty Directory & Attendance",
    subtitle: "Department statistics, faculty profiles, availability status, and daily attendance",
  },
  calendar: {
    title: "Academic Calendar",
    subtitle: "Manage holidays, examination schedules, meetings, and important deadlines",
  },
  reports: {
    title: "Reports & Analytics",
    subtitle: "Department summaries and exportable faculty workload reports",
  },
};

export default function HodDashboard() {
  const { user } = useAuth();
  const [view, setView] = useState("overview");
  const [openQuery, setOpenQuery] = useState(null);
  const [tab, setTab] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const dSearch = useDebounced(search);
  const [leaves, setLeaves] = useState([]);
  const [leavesLoading, setLeavesLoading] = useState(false);
  const [summary, setSummary] = useState(null);
  const [workload, setWorkload] = useState([]);
  const [deptStats, setDeptStats] = useState([]);
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, setPending] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSummary = useCallback(() => {
    api.get("/api/reports/summary").then((r) => setSummary(r.data)).catch(() => {});
    api.get("/api/reports/faculty-workload").then((r) => setWorkload(r.data)).catch(() => {});
    api.get("/api/reports/departments").then((r) => setDeptStats(r.data)).catch(() => {});
    api.get("/api/reports/activity", { params: { limit: 6 } }).then((r) => setActivity(r.data)).catch(() => {});
  }, []);

  const loadLeaves = useCallback(async () => {
    setLeavesLoading(true);
    try {
      const params = {};
      if (tab) params.status = tab;
      if (dSearch) params.q = dSearch;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      const { data } = await api.get("/api/leaves", { params });
      setLeaves(data);
      setError("");
    } catch (err) {
      setError(
        err.response?.status === 422
          ? "The From date cannot be after the To date."
          : "Could not load leave requests."
      );
    } finally {
      setLeavesLoading(false);
    }
  }, [tab, dSearch, dateFrom, dateTo]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (view === "leaves" || view === "overview") {
      const t = setTimeout(() => { loadLeaves(); }, 0);
      return () => clearTimeout(t);
    }
  }, [view, loadLeaves]);

  function ask(leave, action) {
    setNote(""); setError(""); setMsg("");
    setPending({ leave, action });
  }

  async function confirm() {
    setBusy(true);
    try {
      const { data } = await api.patch(`/api/leaves/${pending.leave.id}`, {
        action: pending.action,
        note,
      });
      const extra =
        data.affected_lectures > 0
          ? ` ${data.affected_lectures} lecture(s) need cover: substitutes were suggested, so review them in Substitutions.`
          : pending.action === "approve"
          ? " No lectures are affected."
          : "";
      setMsg(
        `Leave ${pending.action === "approve" ? "approved" : "rejected"}. ${pending.leave.faculty_name} has been notified.${extra}`
      );
      setPending(null);
      loadLeaves();
      loadSummary();
    } catch (err) {
      setError(err.response?.data?.detail || "Action failed.");
      setPending(null);
      loadLeaves();
      loadSummary();
    } finally {
      setBusy(false);
    }
  }

  const approving = pending?.action === "approve";
  const att = summary?.attention;
  const subBadge = (att?.proposed_substitutions || 0) + (att?.unassigned_substitutions || 0);

  const navItems = [
    { key: "overview", label: "Overview", icon: <IconDashboard size={18} /> },
    {
      key: "leaves",
      label: "Leave Requests",
      icon: <IconCalendarClock size={18} />,
      badge: att?.pending_leaves || 0,
      badgeTone: "amber",
    },
    {
      key: "subs",
      label: "Substitutions",
      icon: <IconSwap size={18} />,
      badge: subBadge,
      badgeTone: (att?.unassigned_substitutions || 0) > 0 ? "red" : "amber",
    },
    { key: "tt", label: "Timetable", icon: <IconGrid size={18} /> },
    { key: "faculty", label: "Faculty & Depts", icon: <IconBook size={18} /> },
    { key: "calendar", label: "Calendar", icon: <IconCalendar size={18} /> },
    {
      key: "queries",
      label: "Queries",
      icon: <IconMessage size={18} />,
      badge: att?.open_queries || 0,
      badgeTone: "amber",
    },
    { key: "users", label: "Users", icon: <IconUsers size={18} /> },
    { key: "reports", label: "Reports", icon: <IconBarChart size={18} /> },
  ];

  function goTo(n) {
    if (n.type.startsWith("QUERY_")) {
      setView("queries");
      setOpenQuery(n.ref_id);
    } else if (n.type.startsWith("SUBSTITUTION_")) {
      setView("subs");
    } else if (n.type === "LEAVE_REQUEST") {
      setView("leaves");
      setTab("PENDING");
    }
  }

  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const baseMeta = VIEW_META[view] || VIEW_META.overview;
  const meta =
    view === "overview"
      ? {
          title: isSuperAdmin
            ? "Super Admin Dashboard"
            : `${user?.department ? `${user.department} ` : ""}HOD Dashboard`,
          subtitle: isSuperAdmin
            ? "University-wide overview across all departments, faculty, and timetables"
            : `Department-scoped overview for ${user?.department || "your department"}`,
        }
      : baseMeta;

  const leaveChartData = summary
    ? [
        { label: "Pending", value: summary.leaves.PENDING || 0, color: "#F59E0B" },
        { label: "Approved", value: summary.leaves.APPROVED || 0, color: "#10B981" },
        { label: "Rejected", value: summary.leaves.REJECTED || 0, color: "#EF4444" },
        { label: "Cancelled", value: summary.leaves.CANCELLED || 0, color: "#94A3B8" },
      ]
    : [];

  const subChartData = summary
    ? [
        { label: "Confirmed", value: summary.substitutions.CONFIRMED || 0, color: "#0D9488" },
        { label: "Proposed", value: summary.substitutions.PROPOSED || 0, color: "#F59E0B" },
        { label: "Unassigned", value: summary.substitutions.UNASSIGNED || 0, color: "#EF4444" },
        { label: "Cancelled", value: summary.substitutions.CANCELLED || 0, color: "#CBD5E1" },
      ]
    : [];

  const categoryBars = summary
    ? Object.entries(summary.query_categories || {}).map(([label, value], i) => {
        const palette = ["#1D4ED8", "#0D9488", "#0F1F3D", "#3B82F6", "#64748B", "#F59E0B"];
        return { label, value, color: palette[i % palette.length] };
      })
    : [];

  const totalUsers = summary
    ? Object.values(summary.users || {}).reduce((s, v) => s + v, 0)
    : 0;

  return (
    <Layout
      title={meta.title}
      subtitle={meta.subtitle}
      navItems={navItems}
      activeNav={view}
      onNavChange={(k) => {
        setView(k);
        if (k === "overview" || k === "reports") loadSummary();
      }}
      onNotificationClick={goTo}
    >
      {/* EXECUTIVE OVERVIEW */}
      {view === "overview" && (
        <div className="space-y-6">
          {/* Welcome Banner */}
          <div className="portal-card relative overflow-hidden border-navy-800/10 bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 p-6 text-white sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-royal-500/15 blur-2xl" />
            <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-royal-200">
                  Department Administration
                </p>
                <h2 className="mt-1 font-display text-xl font-bold tracking-tight sm:text-2xl">
                  Welcome back, {user?.name}
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  {att
                    ? att.pending_leaves + att.unassigned_substitutions + att.proposed_substitutions > 0
                      ? `You have ${att.pending_leaves} pending leave(s), ${att.proposed_substitutions} proposed and ${att.unassigned_substitutions} unassigned substitution(s) awaiting review.`
                      : "All leave approvals and lecture substitutions are currently up to date."
                    : "Loading live department overview..."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => { setView("leaves"); setTab("PENDING"); }}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-navy-900 shadow-sm transition-colors hover:bg-slate-100"
                >
                  <IconCalendarClock size={16} />
                  Review leaves
                </button>
                <button
                  type="button"
                  onClick={() => setView("reports")}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20"
                >
                  <IconBarChart size={16} />
                  View reports
                </button>
              </div>
            </div>
          </div>

          {/* Primary KPI Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard
              label="Pending Leaves"
              value={att ? att.pending_leaves : "—"}
              hint="Awaiting decision"
              tone={att?.pending_leaves > 0 ? "amber" : "slate"}
              icon={<IconClock size={20} />}
              onClick={() => { setView("leaves"); setTab("PENDING"); }}
            />
            <StatCard
              label="Proposed Cover"
              value={att ? att.proposed_substitutions : "—"}
              hint="Ready to confirm"
              tone={att?.proposed_substitutions > 0 ? "amber" : "slate"}
              icon={<IconSwap size={20} />}
              onClick={() => setView("subs")}
            />
            <StatCard
              label="Unassigned Slots"
              value={att ? att.unassigned_substitutions : "—"}
              hint="Need a substitute"
              tone={att?.unassigned_substitutions > 0 ? "rose" : "slate"}
              icon={<IconAlertTriangle size={20} />}
              onClick={() => setView("subs")}
            />
            <StatCard
              label="Open Queries"
              value={att ? att.open_queries : "—"}
              hint="Student questions"
              tone={att?.open_queries > 0 ? "royal" : "slate"}
              icon={<IconMessage size={20} />}
              onClick={() => setView("queries")}
            />
            <StatCard
              label="Active Users"
              value={summary ? totalUsers : "—"}
              hint={summary ? `${summary.users.FACULTY} faculty · ${summary.users.STUDENT} students` : "Across roles"}
              tone="teal"
              icon={<IconUsers size={20} />}
              onClick={() => setView("users")}
            />
          </div>

          {/* Analytics Row */}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="portal-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">Leave Requests</h3>
                  <p className="text-xs text-slate-500">Breakdown by approval status</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("leaves")}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  Open
                </button>
              </div>
              {summary ? (
                <DonutChart
                  data={leaveChartData}
                  centerLabel="Leaves"
                  size={132}
                  thickness={16}
                />
              ) : (
                <LoadingRows count={3} />
              )}
            </div>

            <div className="portal-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">Substitutions</h3>
                  <p className="text-xs text-slate-500">Lecture coverage status</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("subs")}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  Review
                </button>
              </div>
              {summary ? (
                <DonutChart
                  data={subChartData}
                  centerLabel="Slots"
                  size={132}
                  thickness={16}
                />
              ) : (
                <LoadingRows count={3} />
              )}
            </div>

            <div className="portal-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">Queries by Category</h3>
                  <p className="text-xs text-slate-500">Student inquiry topics</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("queries")}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  View all
                </button>
              </div>
              {summary ? (
                <HorizontalBarList items={categoryBars} emptyText="No student queries submitted yet." />
              ) : (
                <LoadingRows count={3} />
              )}
            </div>
          </div>

          {/* Bottom Split: Faculty Workload Chart + Quick Leave Queue */}
          <div className="grid gap-6 xl:grid-cols-5">
            <div className="portal-card p-5 xl:col-span-3">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">
                    Faculty Substitution Activity
                  </h3>
                  <p className="text-xs text-slate-500">Lectures missed vs. duties covered</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("reports")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:underline"
                >
                  Full report
                  <IconArrowRight size={13} />
                </button>
              </div>
              <GroupedBarChart
                data={workload}
                seriesA={{ key: "lectures_missed", label: "Lectures missed", color: "#1E3A6D" }}
                seriesB={{ key: "duties_covered", label: "Duties covered", color: "#0D9488" }}
              />
            </div>

            <div className="portal-card flex flex-col overflow-hidden xl:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">
                    Pending Queue
                  </h3>
                  <p className="text-xs text-slate-500">Latest leave requests awaiting action</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setView("leaves"); setTab("PENDING"); }}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  View all
                </button>
              </div>
              {error && <div className="p-4"><Alert type="error">{error}</Alert></div>}
              {msg && <div className="p-4"><Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert></div>}
              {leavesLoading ? (
                <LoadingRows count={3} />
              ) : leaves.filter((l) => l.status === "PENDING").length === 0 ? (
                <EmptyState
                  icon={<IconCalendar size={20} />}
                  title="Queue is clear"
                  description="No pending leave requests right now."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {leaves
                    .filter((l) => l.status === "PENDING")
                    .slice(0, 4)
                    .map((l) => (
                      <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar name={l.faculty_name} role="FACULTY" size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-800">{l.faculty_name}</p>
                            <p className="truncate text-xs text-slate-500 tabular-nums">
                              {l.start_date} → {l.end_date}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => ask(l, "approve")}
                            title="Approve leave"
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-600 hover:text-white"
                          >
                            <IconCheck size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => ask(l, "reject")}
                            title="Reject leave"
                            className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-700 transition-colors hover:bg-rose-600 hover:text-white"
                          >
                            <IconXCircle size={14} />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              )}

              {/* Quick navigation shortcuts */}
              <div className="mt-auto border-t border-slate-100 bg-slate-50/60 p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Quick Actions
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setView("tt")}
                    className="btn-secondary justify-start px-3 py-1.5 text-xs"
                  >
                    <IconGrid size={14} className="text-slate-500" />
                    Timetable
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("faculty")}
                    className="btn-secondary justify-start px-3 py-1.5 text-xs"
                  >
                    <IconBook size={14} className="text-slate-500" />
                    Faculty &amp; depts
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Department Breakdown & Recent Activity Feed */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="portal-card p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">
                    Department Overview
                  </h3>
                  <p className="text-xs text-slate-500">Faculty count &amp; weekly teaching hours</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("faculty")}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  Open directory
                </button>
              </div>
              {deptStats.length === 0 ? (
                <p className="text-sm text-slate-400">Loading departments...</p>
              ) : (
                <HorizontalBarList
                  items={deptStats
                    .filter((d) => d.department !== "Unassigned")
                    .map((d, idx) => ({
                      label: `${d.department} (${d.faculty_count} faculty · ${d.subject_count} subj.)`,
                      value: d.weekly_hours,
                      color: ["#1D4ED8", "#0D9488", "#0F1F3D", "#3B82F6"][idx % 4],
                    }))}
                  emptyText="No departments found."
                />
              )}
            </div>

            <div className="portal-card flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">
                    Recent Activity
                  </h3>
                  <p className="text-xs text-slate-500">Latest leaves, queries &amp; calendar updates</p>
                </div>
                <button
                  type="button"
                  onClick={() => setView("calendar")}
                  className="text-xs font-semibold text-royal-700 hover:underline"
                >
                  Calendar
                </button>
              </div>
              {activity.length === 0 ? (
                <EmptyState icon={<IconClock size={18} />} title="No recent activity" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {activity.map((item) => (
                    <li key={item.id} className="flex items-start gap-3 px-5 py-3 text-sm hover:bg-slate-50/70">
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          item.type === "LEAVE"
                            ? "bg-amber-50 text-amber-700"
                            : item.type === "CALENDAR"
                            ? "bg-teal-50 text-teal-700"
                            : "bg-royal-50 text-royal-700"
                        }`}
                      >
                        {item.type === "LEAVE" ? (
                          <IconCalendarClock size={14} />
                        ) : item.type === "CALENDAR" ? (
                          <IconCalendar size={14} />
                        ) : (
                          <IconMessage size={14} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-slate-800">{item.title}</p>
                        <p className="truncate text-[11px] text-slate-500">{item.detail}</p>
                      </div>
                      <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">
                        {fmt(item.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OTHER MODULES */}
      {view === "subs" && <SubstitutionReview onChanged={loadSummary} />}
      {view === "tt" && <TimetableManager />}
      {view === "faculty" && <FacultyDirectoryPanel />}
      {view === "calendar" && <CalendarPanel />}
      {view === "users" && <UserManager onChanged={loadSummary} />}
      {view === "reports" && <ReportsPanel />}
      {view === "queries" && (
        <QueriesPanel
          title="All queries"
          openId={openQuery}
          onOpened={() => setOpenQuery(null)}
          onChanged={loadSummary}
        />
      )}

      {/* LEAVE REQUESTS TABLE */}
      {view === "leaves" && (
        <div className="portal-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {TABS.map((t) => (
                  <button
                    type="button"
                    key={t.label}
                    onClick={() => setTab(t.key)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      tab === t.key
                        ? "bg-white text-navy-900 shadow-xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
                {leaves.length}
              </span>
            </div>

            <button
              type="button"
              disabled={!leaves.length}
              onClick={() =>
                downloadCsv(
                  "leave-requests.csv",
                  [
                    { key: "faculty_name", label: "Faculty" },
                    { key: "start_date", label: "From" },
                    { key: "end_date", label: "To" },
                    { key: "reason", label: "Reason" },
                    { key: "status", label: "Status" },
                    { key: "decision_note", label: "HOD note" },
                  ],
                  leaves
                )
              }
              className="btn-navy py-1.5 text-xs"
            >
              <IconDownload size={14} />
              Export CSV
            </button>
          </div>

          {/* Filters Toolbar */}
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/50 px-5 py-3 text-sm">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <IconSearch size={15} />
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search faculty or reason..."
                className="portal-input py-1.5 pl-9 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="font-medium text-slate-500">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="portal-input w-auto py-1.5 text-xs tabular-nums"
              />
              <label className="font-medium text-slate-500">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="portal-input w-auto py-1.5 text-xs tabular-nums"
              />
              {(search || dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {(error || msg) && (
            <div className="space-y-2 px-5 pt-4">
              {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
              {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
            </div>
          )}

          {leavesLoading ? (
            <LoadingRows count={5} />
          ) : leaves.length === 0 ? (
            <EmptyState
              icon={<IconCalendar size={24} />}
              title="No leave requests found"
              description={
                tab === "PENDING"
                  ? "There are no pending leave requests waiting for approval."
                  : "Try adjusting your search query or date filters."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="portal-table">
                <thead>
                  <tr>
                    <th>Faculty</th>
                    <th>Leave Dates</th>
                    <th>Reason</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leaves.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td>
                        <div className="flex items-center gap-2.5">
                          <Avatar name={l.faculty_name} role="FACULTY" size="sm" />
                          <span className="font-semibold text-slate-800 whitespace-nowrap">
                            {l.faculty_name}
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap font-medium text-slate-700 tabular-nums">
                        {l.start_date} <span className="text-slate-400">→</span> {l.end_date}
                      </td>
                      <td>
                        <p className="max-w-sm text-slate-700">{l.reason}</p>
                        {l.decision_note && (
                          <p className="mt-1 rounded-md bg-slate-50 px-2 py-0.5 text-xs text-slate-500">
                            <span className="font-semibold text-slate-600">Note:</span> {l.decision_note}
                          </p>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {l.status === "PENDING" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => ask(l, "approve")}
                              className="btn-success px-3 py-1.5 text-xs"
                            >
                              <IconCheck size={13} />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => ask(l, "reject")}
                              className="btn-danger-outline"
                            >
                              Reject
                            </button>
                          </div>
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
      )}

      <ConfirmDialog
        open={!!pending}
        title={approving ? "Approve this leave?" : "Reject this leave?"}
        message={
          pending &&
          `${pending.leave.faculty_name}: ${pending.leave.start_date} → ${pending.leave.end_date}. This cannot be undone.`
        }
        confirmLabel={approving ? "Yes, approve" : "Yes, reject"}
        danger={!approving}
        withNote
        note={note}
        onNote={setNote}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </Layout>
  );
}
