import { useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import StatusBadge from "./StatusBadge";
import { fmt, errText } from "../format";
import { Alert, Avatar } from "./UiPrimitives";
import { IconCheckCircle, IconClose, IconSend } from "./Icons";

export default function QueryThread({ queryId, onClose, onChanged }) {
  const { user } = useAuth();
  const staff = user.role !== "STUDENT";
  const [q, setQ] = useState(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [faculty, setFaculty] = useState([]);
  const [assignTo, setAssignTo] = useState("");

  useEffect(() => {
    api
      .get(`/api/queries/${queryId}`)
      .then((r) => setQ(r.data))
      .catch((e) => setError(errText(e)));
  }, [queryId]);

  useEffect(() => {
    if (user.role === "HOD") {
      api.get("/api/users/faculty").then((r) => setFaculty(r.data)).catch(() => {});
    }
  }, [user.role]);

  async function run(call, after) {
    setBusy(true); setError("");
    try {
      const { data } = await call();
      setQ(data);
      onChanged?.();
      after?.();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  function send() {
    if (text.trim().length < 2) { setError("Please write a message."); return; }
    run(() => api.post(`/api/queries/${q.id}/responses`, { message: text }), () => setText(""));
  }

  const action = (body, after) => run(() => api.patch(`/api/queries/${q.id}`, body), after);

  const open = q && !["CLOSED", "WITHDRAWN"].includes(q.status);
  const studentCanReply = q && !staff && ["RESPONDED", "CLOSED"].includes(q.status);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl animate-scale-in"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-bold text-navy-900">
                {q ? q.category : "Query conversation"}
              </h3>
              {q?.subject_name && (
                <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                  {q.subject_name}
                </span>
              )}
              {q && <StatusBadge status={q.status} />}
            </div>
            {q && (
              <p className="mt-1 text-xs text-slate-500">
                From <strong className="font-semibold text-slate-700">{q.student_name}</strong> · Assigned to{" "}
                <strong className="font-semibold text-slate-700">{q.faculty_name || "Unassigned"}</strong> ·{" "}
                {fmt(q.created_at)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700"
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Thread Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-canvas/50 p-5 sm:p-6">
          {error && <Alert type="error">{error}</Alert>}
          {!q && !error && (
            <div className="py-10 text-center text-sm text-slate-400">Loading conversation...</div>
          )}

          {q && (
            <>
              {/* Original Question */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="mb-2 flex items-center gap-2">
                  <Avatar name={q.student_name} role="STUDENT" size="sm" />
                  <div>
                    <p className="text-xs font-semibold text-slate-800">{q.student_name}</p>
                    <p className="text-[11px] text-slate-400">Original question · {fmt(q.created_at)}</p>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                  {q.description}
                </p>
              </div>

              {q.responses.length === 0 ? (
                <div className="py-4 text-center text-xs font-medium text-slate-400">
                  No replies yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {q.responses.map((r) => {
                    const mine = r.responder_id === user.id;
                    const isStudent = r.responder_role === "STUDENT";
                    return (
                      <div key={r.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-xs ${
                            mine
                              ? "bg-navy-900 text-white"
                              : isStudent
                              ? "border border-royal-200 bg-royal-50 text-slate-800"
                              : "border border-teal-200 bg-teal-50/70 text-slate-800"
                          }`}
                        >
                          <div
                            className={`mb-1 flex flex-wrap items-center gap-1.5 text-[11px] ${
                              mine ? "text-slate-300" : "text-slate-500"
                            }`}
                          >
                            <span className={`font-semibold ${mine ? "text-white" : "text-slate-700"}`}>
                              {r.responder_name}
                            </span>
                            <span className="capitalize">({r.responder_role.toLowerCase()})</span>
                            <span>·</span>
                            <span>{fmt(r.created_at)}</span>
                          </div>
                          <div className="whitespace-pre-wrap leading-relaxed">{r.message}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Action Composer */}
        {q && (
          <div className="space-y-3 border-t border-slate-200 bg-white px-6 py-4">
            {/* Staff Actions */}
            {staff && open && (
              <>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write your response to the student..."
                  className="portal-input resize-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={send}
                      disabled={busy}
                      className="btn-primary py-1.5 text-xs"
                    >
                      <IconSend size={13} />
                      Send reply
                    </button>
                    {q.status === "SUBMITTED" && (
                      <button
                        type="button"
                        onClick={() => action({ action: "start" })}
                        disabled={busy}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        Mark in progress
                      </button>
                    )}
                    {q.status === "RESPONDED" && (
                      <button
                        type="button"
                        onClick={() => action({ action: "close" })}
                        disabled={busy}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        Close query
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">{text.length}/1000</span>
                </div>
              </>
            )}

            {/* HOD Reassignment */}
            {user.role === "HOD" && open && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-semibold text-slate-600">Assign to faculty:</span>
                <select
                  value={assignTo}
                  onChange={(e) => setAssignTo(e.target.value)}
                  className="portal-input w-auto flex-1 py-1 text-xs"
                >
                  <option value="">Select faculty member...</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignTo || busy}
                  onClick={() =>
                    action({ action: "assign", faculty_id: Number(assignTo) }, () => setAssignTo(""))
                  }
                  className="btn-navy px-3 py-1 text-xs"
                >
                  Assign
                </button>
              </div>
            )}

            {/* Student Withdraw */}
            {!staff && q.status === "SUBMITTED" && q.response_count === 0 && (
              confirmWithdraw ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900">
                  <span className="font-medium">Withdraw this query permanently?</span>
                  <button
                    type="button"
                    onClick={() => action({ action: "withdraw" }, () => setConfirmWithdraw(false))}
                    disabled={busy}
                    className="btn-danger px-3 py-1 text-xs"
                  >
                    Yes, withdraw
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmWithdraw(false)}
                    className="btn-secondary px-3 py-1 text-xs"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmWithdraw(true)}
                  className="btn-danger-outline"
                >
                  Withdraw query
                </button>
              )
            )}

            {!staff && q.status === "IN_PROGRESS" && (
              <p className="text-xs font-medium text-slate-500">
                Your query is currently being reviewed. You&apos;ll be notified when a reply is posted.
              </p>
            )}

            {/* Student Follow-up */}
            {studentCanReply && (
              <>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    q.status === "CLOSED"
                      ? "Send a follow-up message (this re-opens the query)..."
                      : "Write a follow-up message..."
                  }
                  className="portal-input resize-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={send}
                    disabled={busy}
                    className="btn-primary py-1.5 text-xs"
                  >
                    <IconSend size={13} />
                    Send follow-up
                  </button>
                  {q.status === "RESPONDED" && (
                    <button
                      type="button"
                      onClick={() => action({ action: "close" })}
                      disabled={busy}
                      className="btn-success py-1.5 text-xs"
                    >
                      <IconCheckCircle size={13} />
                      Mark as resolved
                    </button>
                  )}
                </div>
              </>
            )}

            {!open && !studentCanReply && (
              <p className="text-xs font-medium text-slate-500">
                This query is {q.status.toLowerCase()}.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
