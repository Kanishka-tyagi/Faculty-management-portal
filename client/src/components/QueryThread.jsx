import { useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import StatusBadge from "./StatusBadge";
import { fmt, errText } from "../format";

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
    api.get(`/api/queries/${queryId}`).then((r) => setQ(r.data)).catch((e) => setError(errText(e)));
  }, [queryId]);

  useEffect(() => {
    if (user.role === "HOD") api.get("/api/users/faculty").then((r) => setFaculty(r.data)).catch(() => {});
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-xl bg-white shadow-lg">
        <div className="flex items-start justify-between border-b p-4">
          <div>
            <h3 className="text-lg font-semibold">{q ? q.category : "Query"}{q?.subject_name && <span className="font-normal text-slate-500"> · {q.subject_name}</span>}</h3>
            {q && (
              <p className="mt-0.5 text-xs text-slate-500">
                From {q.student_name} · To {q.faculty_name || "not assigned yet"} · {fmt(q.created_at)}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {q && <StatusBadge status={q.status} />}
            <button onClick={onClose} aria-label="Close" className="rounded px-2 text-xl leading-none text-slate-400 hover:bg-slate-100">×</button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {error && <div className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          {!q && !error && <p className="text-sm text-slate-500">Loading...</p>}
          {q && (
            <>
              <div className="rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap">{q.description}</div>
              {q.responses.length === 0 && <p className="text-sm text-slate-500">No replies yet.</p>}
              {q.responses.map((r) => {
                const mine = r.responder_id === user.id;
                return (
                  <div key={r.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${r.responder_role === "STUDENT" ? "bg-indigo-100" : "bg-green-50 ring-1 ring-green-200"}`}>
                      <div className="mb-0.5 text-xs text-slate-500">{r.responder_name} ({r.responder_role.toLowerCase()}) · {fmt(r.created_at)}</div>
                      <div className="whitespace-pre-wrap">{r.message}</div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {q && (
          <div className="space-y-2 border-t p-4">
            {/* ----- staff ----- */}
            {staff && open && (
              <>
                <textarea rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder="Write a reply..." className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={send} disabled={busy}
                    className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">Send reply</button>
                  {q.status === "SUBMITTED" && (
                    <button onClick={() => action({ action: "start" })} disabled={busy}
                      className="rounded bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">Mark in progress</button>
                  )}
                  {q.status === "RESPONDED" && (
                    <button onClick={() => action({ action: "close" })} disabled={busy}
                      className="rounded bg-slate-200 px-3 py-1.5 text-sm hover:bg-slate-300">Close query</button>
                  )}
                </div>
              </>
            )}
            {user.role === "HOD" && open && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-500">Assign to</span>
                <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)}
                  className="rounded border border-slate-300 px-2 py-1">
                  <option value="">Select faculty...</option>
                  {faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
                <button disabled={!assignTo || busy}
                  onClick={() => action({ action: "assign", faculty_id: Number(assignTo) }, () => setAssignTo(""))}
                  className="rounded bg-slate-800 px-3 py-1 text-white disabled:opacity-50">Assign</button>
              </div>
            )}

            {/* ----- student ----- */}
            {!staff && q.status === "SUBMITTED" && q.response_count === 0 && (
              confirmWithdraw ? (
                <div className="flex items-center gap-2 text-sm">
                  <span>Withdraw this query?</span>
                  <button onClick={() => action({ action: "withdraw" }, () => setConfirmWithdraw(false))} disabled={busy}
                    className="rounded bg-red-600 px-3 py-1 text-white">Yes, withdraw</button>
                  <button onClick={() => setConfirmWithdraw(false)} className="rounded border px-3 py-1">No</button>
                </div>
              ) : (
                <button onClick={() => setConfirmWithdraw(true)}
                  className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">Withdraw query</button>
              )
            )}
            {!staff && q.status === "IN_PROGRESS" && (
              <p className="text-sm text-slate-500">Waiting for a reply from the faculty.</p>
            )}
            {studentCanReply && (
              <>
                <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder={q.status === "CLOSED" ? "Send a follow-up (this re-opens the query)..." : "Send a follow-up..."}
                  className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                <div className="flex gap-2">
                  <button onClick={send} disabled={busy}
                    className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">Send follow-up</button>
                  {q.status === "RESPONDED" && (
                    <button onClick={() => action({ action: "close" })} disabled={busy}
                      className="rounded bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700">Mark as resolved</button>
                  )}
                </div>
              </>
            )}
            {!open && <p className="text-sm text-slate-500">This query is {q.status.toLowerCase()}.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
