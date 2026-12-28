import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import ConfirmDialog from "../components/ConfirmDialog";
import SubstitutionReview from "../components/SubstitutionReview";
import TimetableManager from "../components/TimetableManager";
import QueriesPanel from "../components/QueriesPanel";
import UserManager from "../components/UserManager";
import ReportsPanel from "../components/ReportsPanel";
import useDebounced from "../useDebounced";
import { downloadCsv } from "../format";
import api from "../api";

const TABS = [
  { key: "PENDING", label: "Pending" },
  { key: "", label: "All" },
];

export default function HodDashboard() {
  const [view, setView] = useState("leaves");   // "leaves" | "subs" | "tt" | "queries"
  const [openQuery, setOpenQuery] = useState(null);
  const [tab, setTab] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const dSearch = useDebounced(search);
  const [leaves, setLeaves] = useState([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [pending, setPending] = useState(null); // { leave, action }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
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
      setError(err.response?.status === 422 ? "The From date cannot be after the To date." : "Could not load leave requests.");
    }
  }

  useEffect(() => { load(); }, [tab, dSearch, dateFrom, dateTo]);   // eslint-disable-line react-hooks/exhaustive-deps

  function ask(leave, action) {
    setNote(""); setError(""); setMsg("");
    setPending({ leave, action });
  }

  async function confirm() {
    setBusy(true);
    try {
      const { data } = await api.patch(`/api/leaves/${pending.leave.id}`, { action: pending.action, note });
      const extra = data.affected_lectures > 0
        ? ` ${data.affected_lectures} lecture(s) need cover: substitutes were suggested, so review them in the Substitutions tab.`
        : pending.action === "approve" ? " No lectures are affected." : "";
      setMsg(`Leave ${pending.action === "approve" ? "approved" : "rejected"}. ${pending.leave.faculty_name} has been notified.${extra}`);
      setPending(null);
      load();
    } catch (err) {
      setError(err.response?.data?.detail || "Action failed.");
      setPending(null);
      load();
    } finally {
      setBusy(false);
    }
  }

  const approving = pending?.action === "approve";

  // jump to the right tab when a notification is clicked
  function goTo(n) {
    if (n.type.startsWith("QUERY_")) { setView("queries"); setOpenQuery(n.ref_id); }
    else if (n.type.startsWith("SUBSTITUTION_")) setView("subs");
    else if (n.type === "LEAVE_REQUEST") { setView("leaves"); setTab("PENDING"); }
  }

  return (
    <Layout title="HOD / Admin Dashboard" onNotificationClick={goTo}>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {[["leaves", "Leave requests"], ["subs", "Substitutions"], ["tt", "Timetable"], ["queries", "Queries"], ["users", "Users"], ["reports", "Reports"]].map(([k, label]) => (
          <button key={k} onClick={() => setView(k)}
            className={`rounded-full px-4 py-1.5 font-medium ${view === k ? "bg-indigo-600 text-white" : "bg-white shadow"}`}>
            {label}
          </button>
        ))}
      </div>

      {view === "subs" && <SubstitutionReview />}
      {view === "tt" && <TimetableManager />}
      {view === "users" && <UserManager />}
      {view === "reports" && <ReportsPanel />}
      {view === "queries" && <QueriesPanel title="All queries" openId={openQuery} onOpened={() => setOpenQuery(null)} />}

      {view === "leaves" && (
      <div className="rounded-xl bg-white p-5 shadow">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Leave requests</h2>
          <div className="flex gap-1 text-sm">
            {TABS.map((t) => (
              <button key={t.label} onClick={() => setTab(t.key)}
                className={`rounded px-3 py-1 ${tab === t.key ? "bg-indigo-600 text-white" : "bg-slate-100"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search faculty or reason"
            className="rounded border border-slate-300 px-3 py-1.5" />
          <label className="text-slate-500">From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded border border-slate-300 px-2 py-1" />
          <label className="text-slate-500">To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded border border-slate-300 px-2 py-1" />
          {(search || dateFrom || dateTo) && (
            <button onClick={() => { setSearch(""); setDateFrom(""); setDateTo(""); }} className="rounded bg-slate-100 px-3 py-1">Clear</button>
          )}
          <button disabled={!leaves.length} onClick={() => downloadCsv("leave-requests.csv", [
              { key: "faculty_name", label: "Faculty" }, { key: "start_date", label: "From" }, { key: "end_date", label: "To" },
              { key: "reason", label: "Reason" }, { key: "status", label: "Status" }, { key: "decision_note", label: "HOD note" }], leaves)}
            className="ml-auto rounded bg-slate-800 px-3 py-1 text-white disabled:opacity-50">Download CSV</button>
        </div>

        {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {msg && <div className="mb-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{msg}</div>}

        {leaves.length === 0 ? (
          <p className="text-sm text-slate-500">No leave requests.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-slate-500">
                <tr><th className="py-2">Faculty</th><th>Dates</th><th>Reason</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {leaves.map((l) => (
                  <tr key={l.id} className="border-b last:border-0">
                    <td className="py-2 pr-2">{l.faculty_name}</td>
                    <td className="whitespace-nowrap pr-2">{l.start_date} → {l.end_date}</td>
                    <td className="pr-2">
                      {l.reason}
                      {l.decision_note && <div className="text-xs text-slate-500">Note: {l.decision_note}</div>}
                    </td>
                    <td className="pr-2"><StatusBadge status={l.status} /></td>
                    <td className="whitespace-nowrap">
                      {l.status === "PENDING" && (
                        <>
                          <button onClick={() => ask(l, "approve")}
                            className="mr-1 rounded bg-green-600 px-3 py-1 text-white hover:bg-green-700">Approve</button>
                          <button onClick={() => ask(l, "reject")}
                            className="rounded bg-red-600 px-3 py-1 text-white hover:bg-red-700">Reject</button>
                        </>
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
        message={pending && `${pending.leave.faculty_name}: ${pending.leave.start_date} → ${pending.leave.end_date}. This cannot be undone.`}
        confirmLabel={approving ? "Yes, approve" : "Yes, reject"}
        danger={!approving}
        withNote note={note} onNote={setNote}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </Layout>
  );
}
