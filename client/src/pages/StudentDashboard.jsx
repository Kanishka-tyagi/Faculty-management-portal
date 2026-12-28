import { useCallback, useEffect, useState } from "react";
import Layout from "../components/Layout";
import QueriesPanel from "../components/QueriesPanel";
import CalendarPanel from "../components/CalendarPanel";
import { StatCard } from "../components/UiPrimitives";
import { useAuth } from "../auth/AuthContext";
import api from "../api";
import {
  IconCalendar,
  IconCheckCircle,
  IconClock,
  IconMessage,
  IconShield,
} from "../components/Icons";

export default function StudentDashboard() {
  const { user } = useAuth();
  const [view, setView] = useState("queries");
  const [openId, setOpenId] = useState(null);
  const [stats, setStats] = useState({ total: 0, active: 0, responded: 0, closed: 0 });

  const loadStats = useCallback(() => {
    api
      .get("/api/queries")
      .then(({ data }) => {
        setStats({
          total: data.length,
          active: data.filter((q) => q.status === "SUBMITTED" || q.status === "IN_PROGRESS").length,
          responded: data.filter((q) => q.status === "RESPONDED").length,
          closed: data.filter((q) => q.status === "CLOSED").length,
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const navItems = [
    { key: "queries", label: "My Queries", icon: <IconMessage size={18} /> },
    { key: "calendar", label: "Academic Calendar", icon: <IconCalendar size={18} /> },
  ];

  return (
    <Layout
      title={view === "calendar" ? "Academic Calendar" : "Student Portal"}
      subtitle={
        view === "calendar"
          ? "Upcoming university holidays, exams, events, and deadlines"
          : "Submit academic queries, track status updates, and view faculty responses"
      }
      navItems={navItems}
      activeNav={view}
      onNavChange={setView}
      onNotificationClick={(n) => {
        if (n.type.startsWith("QUERY_")) {
          setView("queries");
          setOpenId(n.ref_id);
        }
      }}
    >
      {view === "calendar" ? (
        <CalendarPanel readOnly />
      ) : (
        <div className="space-y-6">
          {/* Welcome Banner */}
          <div className="portal-card overflow-hidden border-navy-800/10 bg-gradient-to-r from-navy-900 via-navy-800 to-navy-700 p-6 text-white sm:p-7">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-royal-200">
                  Student Workspace
                </p>
                <h2 className="mt-1 font-display text-xl font-bold tracking-tight sm:text-2xl">
                  Welcome back, {user?.name}
                </h2>
                <p className="mt-1 text-sm text-slate-300">
                  Track all your academic questions and faculty responses in one place.
                </p>
              </div>
              <div className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-medium text-white">
                <IconShield size={15} className="text-teal-300" />
                Direct Faculty &amp; HOD Desk
              </div>
            </div>
          </div>

          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard
              label="Total Queries"
              value={stats.total}
              hint="All submitted requests"
              tone="navy"
              icon={<IconMessage size={20} />}
            />
            <StatCard
              label="In Review"
              value={stats.active}
              hint="Submitted or in progress"
              tone={stats.active > 0 ? "amber" : "slate"}
              icon={<IconClock size={20} />}
            />
            <StatCard
              label="Responded"
              value={stats.responded}
              hint="Awaiting your review"
              tone={stats.responded > 0 ? "teal" : "slate"}
              icon={<IconCheckCircle size={20} />}
            />
            <StatCard
              label="Resolved"
              value={stats.closed}
              hint="Closed queries"
              tone="emerald"
              icon={<IconCheckCircle size={20} />}
            />
          </div>

          {/* Queries Module */}
          <QueriesPanel openId={openId} onOpened={() => setOpenId(null)} onChanged={loadStats} />
        </div>
      )}
    </Layout>
  );
}
