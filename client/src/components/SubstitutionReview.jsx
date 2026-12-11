import { useEffect, useState } from "react";
import StatusBadge from "./StatusBadge";
import ConfirmDialog from "./ConfirmDialog";
import api from "../api";

const FILTERS = [
  { key: "PROPOSED", label: "Proposed" },
  { key: "UNASSIGNED", label: "Unassigned" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "", label: "All" },
];

const errText = (err) => {
  const d = err.response?.data?.detail;
  return typeof d === "string" ? d : "Action failed.";
};

export default function SubstitutionReview() {
  const [filter, setFilter] = useState("PROPOSED");
  const [subs, setSubs] = useState([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [dialog, setDialog] = useState(null);   // { sub, action: "confirm" | "reject" }
  const [change, setChange] = useState(null);   // { sub, candidates, chosen }
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const { data } = await api.get("/api/substitutions", { params: filter ? { status: filter } : {} });
      setSubs(data);
    } catch (err) {
      setError(errText(err));
    }
  }
  useEffect(() => { load(); }, [filter]);

  const info = (s) => `${s.subject_name} (${s.class_name}), period ${s.period} on ${s.date}`;

  async function patch(sub, payload, okMsg) {
    setBusy(true); setError(""); setMsg("");
    try {
      await api.patch(`/api/substitutions/${sub.id}`, payload);
      setMsg(okMsg);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false); setDialog(null); setChange(null);
      load();
    }
  }

  async function openChange(sub) {
    setError(""); setMsg("");
    try {
      const { data } = await api.get(`/api/substitutions/${sub.id}/candidates`);
      setChange({ sub, candidates: data, chosen: data[0]?.id ?? "" });
    } catch (err) {
      setError(errText(err));
    }
  }

  async function confirmAll() {
    setBusy(true); setError(""); setMsg("");
    try {
      const leaveIds = [...new Set(subs.filter((s) => s.status === "PROPOSED").map((s) => s.leave_id))];
      let confirmed = 0, skipped = 0;
      for (const id of leaveIds) {
        const { data } = await api.post("/api/substitutions/confirm-all", null, { params: { leave_id: id } });
        confirmed += data.confirmed; skipped += data.skipped.length;
      }
      setMsg(`${confirmed} confirmed${skipped ? `, ${skipped} skipped (no longer available, review them)` : ""}.`);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false); load();
    }
  }

  const proposedCount = subs.filter((s) => s.status === "PROPOSED").length;

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Lecture substitutions</h2>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {FILTERS.map((f) => (
            <button key={f.label} onClick={() => setFilter(f.key)}
              className={`rounded px-3 py-1 ${filter === f.key ? "bg-indigo-600 text-white" : "bg-slate-100"}`}>
              {f.label}
            </button>
          ))}
          {proposedCount > 0 && (
            <button onClick={confirmAll} disabled={busy}
              className="ml-2 rounded bg-green-600 px-3 py-1 text-white hover:bg-green-700 disabled:opacity-60">
              Confirm all ({proposedCount})
            </button>
          )}
        </div>
      </div>

      {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {msg && <div className="mb-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{msg}</div>}

      {subs.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing here.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-slate-500">
              <tr><th className="py-2">Date</th><th>Lecture</th><th>Absent</th><th>Substitute</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="whitespace-nowrap py-2 pr-2">{s.date}<div className="text-xs text-slate-500">Period {s.period}</div></td>
                  <td className="pr-2">{s.subject_name}<div className="text-xs text-slate-500">{s.class_name}</div></td>
                  <td className="pr-2">{s.absent_faculty_name}</td>
                  <td className="pr-2">
                    {s.substitute_name || <span className="text-red-600">None available</span>}
                    {s.substitute_name && s.status === "PROPOSED" && s.proposed_by_system &&
                      <div className="text-xs text-slate-500">auto-suggested</div>}
                  </td>
                  <td className="pr-2"><StatusBadge status={s.status} /></td>
                  <td className="whitespace-nowrap">
                    {s.status === "PROPOSED" && (
                      <button onClick={() => setDialog({ sub: s, action: "confirm" })}
                        className="mr-1 rounded bg-green-600 px-2 py-1 text-white hover:bg-green-700">Confirm</button>
                    )}
                    {(s.status === "PROPOSED" || s.status === "UNASSIGNED" || s.status === "CONFIRMED") && (
                      <button onClick={() => openChange(s)}
                        className="mr-1 rounded bg-slate-200 px-2 py-1 hover:bg-slate-300">
                        {s.status === "UNASSIGNED" ? "Assign" : "Change"}
                      </button>
                    )}
                    {(s.status === "PROPOSED" || s.status === "CONFIRMED") && (
                      <button onClick={() => setDialog({ sub: s, action: "reject" })}
                        className="rounded bg-red-600 px-2 py-1 text-white hover:bg-red-700">
                        {s.status === "CONFIRMED" ? "Cancel" : "Reject"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={!!dialog}
        title={dialog?.action === "confirm" ? "Confirm this substitution?" : "Remove this substitute?"}
        message={dialog && (dialog.action === "confirm"
          ? `${dialog.sub.substitute_name} will cover ${info(dialog.sub)} for ${dialog.sub.absent_faculty_name}. They will be notified.`
          : `${info(dialog.sub)} will go back to unassigned.`)}
        confirmLabel={dialog?.action === "confirm" ? "Yes, confirm" : "Yes, remove"}
        danger={dialog?.action === "reject"}
        busy={busy}
        onConfirm={() => patch(dialog.sub, { action: dialog.action },
          dialog.action === "confirm" ? "Substitution confirmed. Both faculty were notified." : "Substitute removed.")}
        onCancel={() => setDialog(null)}
      />

      {change && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-lg">
            <h3 className="mb-1 text-lg font-semibold">{change.sub.status === "UNASSIGNED" ? "Assign" : "Change"} substitute</h3>
            <p className="mb-3 text-sm text-slate-600">{info(change.sub)} (for {change.sub.absent_faculty_name})</p>
            {change.candidates.length === 0 ? (
              <p className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
                No faculty member is free for this period.
              </p>
            ) : (
              <div className="mb-3 max-h-60 space-y-1 overflow-y-auto">
                {change.candidates.map((c) => (
                  <label key={c.id} className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-sm ${
                    change.chosen === c.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200"}`}>
                    <input type="radio" name="cand" className="mt-1" checked={change.chosen === c.id}
                      onChange={() => setChange({ ...change, chosen: c.id })} />
                    <span>
                      {c.name}
                      <span className="block text-xs text-slate-500">
                        {[c.owes_absent > 0 && `owes ${change.sub.absent_faculty_name} ${c.owes_absent}`,
                          c.same_subject && "same subject",
                          `${c.week_load} duties this week`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button onClick={() => setChange(null)} className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
              <button disabled={busy || !change.chosen}
                onClick={() => patch(change.sub, { action: "change", substitute_id: change.chosen },
                  "Substitute assigned and confirmed. Both faculty were notified.")}
                className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
                {busy ? "Saving..." : "Assign & confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
