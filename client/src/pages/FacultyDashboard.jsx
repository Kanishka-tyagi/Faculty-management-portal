import { useEffect, useState } from "react";
import Layout from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import DutiesCard from "../components/DutiesCard";
import BalancesCard from "../components/BalancesCard";
import QueriesPanel from "../components/QueriesPanel";
import ConfirmDialog from "../components/ConfirmDialog";
import api from "../api";

const today = () => new Date().toISOString().slice(0, 10);

function errorText(err) {
  const d = err.response?.data?.detail;
  if (!err.response) return "Cannot reach the server.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => x.msg.replace("Value error, ", "")).join(". ");
  return "Something went wrong.";
}

export default function FacultyDashboard() {
  const [leaves, setLeaves] = useState([]);
  const [form, setForm] = useState({ start_date: "", end_date: "", reason: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [openQuery, setOpenQuery] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  async function loadLeaves() {
    try {
      const { data } = await api.get("/api/leaves");
      setLeaves(data);
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => { loadLeaves(); }, []);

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

  return (
    <Layout title="Faculty Dashboard"
      onNotificationClick={(n) => { if (n.type.startsWith("QUERY_")) setOpenQuery(n.ref_id); }}>
      <div className="grid gap-4 md:grid-cols-5">
        <form onSubmit={submit} className="rounded-xl bg-white p-5 shadow md:col-span-2">
          <h2 className="mb-3 font-semibold">Apply for leave</h2>

          {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          {success && <div className="mb-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{success}</div>}

          <label className="mb-1 block text-sm font-medium">From</label>
          <input type="date" min={today()} value={form.start_date} onChange={set("start_date")}
            className="mb-3 w-full rounded border border-slate-300 px-3 py-2" />

          <label className="mb-1 block text-sm font-medium">To</label>
          <input type="date" min={form.start_date || today()} value={form.end_date} onChange={set("end_date")}
            className="mb-3 w-full rounded border border-slate-300 px-3 py-2" />

          <label className="mb-1 block text-sm font-medium">Reason</label>
          <textarea rows={3} maxLength={500} value={form.reason} onChange={set("reason")}
            className="mb-3 w-full rounded border border-slate-300 px-3 py-2" />

          <button disabled={loading}
            className="w-full rounded bg-indigo-600 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
            {loading ? "Submitting..." : "Submit request"}
          </button>
        </form>

        <div className="rounded-xl bg-white p-5 shadow md:col-span-3">
          <h2 className="mb-3 font-semibold">My leave history</h2>
          {leaves.length === 0 ? (
            <p className="text-sm text-slate-500">No leave requests yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-slate-500">
                  <tr><th className="py-2">Dates</th><th>Reason</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                  {leaves.map((l) => (
                    <tr key={l.id} className="border-b last:border-0">
                      <td className="py-2 whitespace-nowrap">{l.start_date} → {l.end_date}</td>
                      <td className="pr-2">
                        {l.reason}
                        {l.decision_note && <div className="text-xs text-slate-500">HOD: {l.decision_note}</div>}
                      </td>
                      <td><StatusBadge status={l.status} /></td>
                      <td className="pl-2 text-right">
                        {l.status === "PENDING" && (
                          <button onClick={() => setCancelTarget(l)} className="rounded border border-red-300 px-2 py-0.5 text-xs text-red-600 hover:bg-red-50">Cancel</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <DutiesCard />
        <BalancesCard />
      </div>

      <div className="mt-4">
        <QueriesPanel title="Student queries" openId={openQuery} onOpened={() => setOpenQuery(null)} />
      </div>
      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel this leave request?"
        message={cancelTarget && `${cancelTarget.start_date} to ${cancelTarget.end_date}. The HOD will be told, and you can apply again.`}
        confirmLabel="Yes, cancel it" danger busy={loading}
        onConfirm={cancelLeave} onCancel={() => setCancelTarget(null)}
      />
    </Layout>
  );
}
