import { useCallback, useEffect, useState } from "react";
import StatusBadge from "./StatusBadge";
import ConfirmDialog from "./ConfirmDialog";
import { Alert, Avatar, EmptyState, LoadingRows } from "./UiPrimitives";
import { IconCheck, IconClose, IconSwap, IconUsers } from "./Icons";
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

export default function SubstitutionReview({ onChanged }) {
  const [filter, setFilter] = useState("PROPOSED");
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [dialog, setDialog] = useState(null);
  const [change, setChange] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/substitutions", {
        params: filter ? { status: filter } : {},
      });
      setSubs(data);
    } catch (err) {
      setError(errText(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    const t = setTimeout(() => { load(); }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const info = (s) => `${s.subject_name} (${s.class_name}), period ${s.period} on ${s.date}`;

  async function patch(sub, payload, okMsg) {
    setBusy(true); setError(""); setMsg("");
    try {
      await api.patch(`/api/substitutions/${sub.id}`, payload);
      setMsg(okMsg);
      onChanged?.();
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
      onChanged?.();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
      load();
    }
  }

  const proposedCount = subs.filter((s) => s.status === "PROPOSED").length;

  return (
    <div className="portal-card overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1">
            {FILTERS.map((f) => (
              <button
                type="button"
                key={f.label}
                onClick={() => setFilter(f.key)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  filter === f.key
                    ? "bg-white text-navy-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
            {subs.length}
          </span>
        </div>

        {proposedCount > 0 && (
          <button
            type="button"
            onClick={confirmAll}
            disabled={busy}
            className="btn-success py-1.5 text-xs"
          >
            <IconCheck size={14} />
            Confirm all ({proposedCount})
          </button>
        )}
      </div>

      {(error || msg) && (
        <div className="space-y-2 px-5 pt-4">
          {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
          {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
        </div>
      )}

      {loading ? (
        <LoadingRows count={4} />
      ) : subs.length === 0 ? (
        <EmptyState
          icon={<IconSwap size={24} />}
          title="No substitutions here"
          description={
            filter === "PROPOSED"
              ? "There are no auto-suggested substitutions awaiting confirmation."
              : filter === "UNASSIGNED"
              ? "Great news! Every affected lecture currently has cover assigned."
              : "No substitution records match this filter."
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="portal-table">
            <thead>
              <tr>
                <th>Date &amp; Period</th>
                <th>Lecture</th>
                <th>Absent Faculty</th>
                <th>Substitute</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap">
                    <div className="font-semibold text-slate-800 tabular-nums">{s.date}</div>
                    <span className="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500">
                      Period {s.period}
                    </span>
                  </td>
                  <td>
                    <div className="font-semibold text-slate-800">{s.subject_name}</div>
                    <div className="text-xs text-slate-500">{s.class_name}</div>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <Avatar name={s.absent_faculty_name} role="FACULTY" size="sm" />
                      <span className="whitespace-nowrap text-slate-700">{s.absent_faculty_name}</span>
                    </div>
                  </td>
                  <td>
                    {s.substitute_name ? (
                      <div>
                        <span className="font-medium text-slate-800">{s.substitute_name}</span>
                        {s.status === "PROPOSED" && s.proposed_by_system && (
                          <span className="mt-0.5 block text-[11px] font-medium text-royal-600">
                            Auto-suggested
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-rose-600">None available</span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {s.status === "PROPOSED" && (
                        <button
                          type="button"
                          onClick={() => setDialog({ sub: s, action: "confirm" })}
                          className="btn-success px-2.5 py-1.5 text-xs"
                        >
                          <IconCheck size={13} />
                          Confirm
                        </button>
                      )}
                      {(s.status === "PROPOSED" || s.status === "UNASSIGNED" || s.status === "CONFIRMED") && (
                        <button
                          type="button"
                          onClick={() => openChange(s)}
                          className="btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          {s.status === "UNASSIGNED" ? "Assign" : "Change"}
                        </button>
                      )}
                      {(s.status === "PROPOSED" || s.status === "CONFIRMED") && (
                        <button
                          type="button"
                          onClick={() => setDialog({ sub: s, action: "reject" })}
                          className="btn-danger-outline"
                        >
                          {s.status === "CONFIRMED" ? "Cancel" : "Reject"}
                        </button>
                      )}
                    </div>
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
        message={
          dialog &&
          (dialog.action === "confirm"
            ? `${dialog.sub.substitute_name} will cover ${info(dialog.sub)} for ${dialog.sub.absent_faculty_name}. They will be notified.`
            : `${info(dialog.sub)} will go back to unassigned.`)
        }
        confirmLabel={dialog?.action === "confirm" ? "Yes, confirm" : "Yes, remove"}
        danger={dialog?.action === "reject"}
        busy={busy}
        onConfirm={() =>
          patch(
            dialog.sub,
            { action: dialog.action },
            dialog.action === "confirm"
              ? "Substitution confirmed. Both faculty were notified."
              : "Substitute removed."
          )
        }
        onCancel={() => setDialog(null)}
      />

      {/* Candidate Picker Modal */}
      {change && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                  <IconUsers size={19} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900">
                    {change.sub.status === "UNASSIGNED" ? "Assign" : "Change"} substitute
                  </h3>
                  <p className="text-xs text-slate-500">
                    {info(change.sub)} (for {change.sub.absent_faculty_name})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChange(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <IconClose size={16} />
              </button>
            </div>

            {change.candidates.length === 0 ? (
              <Alert type="warning">No faculty member is free for this period.</Alert>
            ) : (
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {change.candidates.map((c) => {
                  const selected = change.chosen === c.id;
                  return (
                    <label
                      key={c.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition-all ${
                        selected
                          ? "border-royal-600 bg-royal-50/70 ring-1 ring-royal-600/20"
                          : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="cand"
                        className="accent-royal-700"
                        checked={selected}
                        onChange={() => setChange({ ...change, chosen: c.id })}
                      />
                      <Avatar name={c.name} role="FACULTY" size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-800">{c.name}</p>
                        <div className="mt-0.5 flex flex-wrap gap-1.5 text-[11px]">
                          {c.owes_absent > 0 && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                              Owes {c.owes_absent}
                            </span>
                          )}
                          {c.same_subject && (
                            <span className="rounded bg-teal-100 px-1.5 py-0.5 font-medium text-teal-800">
                              Same subject
                            </span>
                          )}
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 tabular-nums">
                            {c.week_load} this week
                          </span>
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2.5">
              <button type="button" onClick={() => setChange(null)} className="btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !change.chosen}
                onClick={() =>
                  patch(
                    change.sub,
                    { action: "change", substitute_id: change.chosen },
                    "Substitute assigned and confirmed. Both faculty were notified."
                  )
                }
                className="btn-primary"
              >
                {busy ? "Saving..." : "Assign & confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
