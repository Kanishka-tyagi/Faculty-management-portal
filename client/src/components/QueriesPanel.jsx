import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import StatusBadge from "./StatusBadge";
import QueryThread from "./QueryThread";
import useDebounced from "../useDebounced";
import { fmt, errText } from "../format";

const FILTERS = [["", "All"], ["SUBMITTED", "New"], ["IN_PROGRESS", "In progress"], ["RESPONDED", "Responded"], ["CLOSED", "Closed"]];

function NewQuery({ onDone, onCancel }) {
  const [cats, setCats] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [f, setF] = useState({ category: "", subject_id: "", faculty_id: "", description: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/api/queries/categories").then((r) => setCats(r.data)).catch(() => {});
    api.get("/api/subjects").then((r) => setSubjects(r.data)).catch(() => {});
    api.get("/api/users/faculty").then((r) => setFaculty(r.data)).catch(() => {});
  }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const input = "w-full rounded border border-slate-300 px-3 py-2 text-sm";

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!f.category) { setError("Please choose a category."); return; }
    if (f.description.trim().length < 10) { setError("Please describe your query in at least 10 characters."); return; }
    setBusy(true);
    try {
      await api.post("/api/queries", {
        category: f.category, description: f.description,
        subject_id: f.subject_id ? Number(f.subject_id) : null,
        faculty_id: f.faculty_id ? Number(f.faculty_id) : null,
      });
      onDone();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={submit} className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-lg">
        <h3 className="mb-3 text-lg font-semibold">New query</h3>
        {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        <label className="mb-1 block text-sm font-medium">Category</label>
        <select value={f.category} onChange={set("category")} className={`${input} mb-3`}>
          <option value="">Select...</option>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>

        <label className="mb-1 block text-sm font-medium">Subject (optional)</label>
        <select value={f.subject_id} onChange={set("subject_id")} className={`${input} mb-3`}>
          <option value="">Not subject specific</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
        </select>

        <label className="mb-1 block text-sm font-medium">Ask (optional)</label>
        <select value={f.faculty_id} onChange={set("faculty_id")} className={`${input} mb-3`}>
          <option value="">Anyone (the HOD or any faculty can answer)</option>
          {faculty.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>

        <label className="mb-1 block text-sm font-medium">Your question</label>
        <textarea rows={5} maxLength={1000} value={f.description} onChange={set("description")}
          className={`${input} mb-1`} placeholder="Describe your query clearly..." />
        <p className="mb-3 text-right text-xs text-slate-400">{f.description.length}/1000</p>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
          <button disabled={busy}
            className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
            {busy ? "Submitting..." : "Submit query"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function QueriesPanel({ openId, onOpened, title = "Queries" }) {
  const { user } = useAuth();
  const student = user.role === "STUDENT";
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const dSearch = useDebounced(search);
  const [rows, setRows] = useState([]);
  const [threadId, setThreadId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/queries", { params: { ...(filter ? { status: filter } : {}), ...(dSearch ? { q: dSearch } : {}) } });
      setRows(data);
    } catch (err) {
      setError(errText(err));
    }
  }, [filter, dSearch]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (openId) { setThreadId(openId); onOpened?.(); }
  }, [openId]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{student ? "My queries" : title}</h2>
        <div className="flex flex-wrap items-center gap-1 text-sm">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search queries"
            className="mr-1 rounded border border-slate-300 px-3 py-1" />
          {FILTERS.map(([k, label]) => (
            <button key={label} onClick={() => setFilter(k)}
              className={`rounded px-3 py-1 ${filter === k ? "bg-indigo-600 text-white" : "bg-slate-100"}`}>{label}</button>
          ))}
          {student && (
            <button onClick={() => { setMsg(""); setCreating(true); }}
              className="ml-2 rounded bg-green-600 px-3 py-1 font-medium text-white hover:bg-green-700">+ New query</button>
          )}
        </div>
      </div>

      {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {msg && <div className="mb-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{msg}</div>}

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">{student ? "You have not asked any queries yet." : "No queries here."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-slate-500">
              <tr>
                {!student && <th className="py-2">Student</th>}
                <th className={student ? "py-2" : ""}>Query</th>
                <th>{student ? "Asked to" : "Assigned"}</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => setThreadId(r.id)}
                  className="cursor-pointer border-b last:border-0 hover:bg-slate-50">
                  {!student && <td className="py-2 pr-2">{r.student_name}</td>}
                  <td className={`pr-2 ${student ? "py-2" : ""}`}>
                    <span className="font-medium">{r.category}</span>
                    {r.subject_name && <span className="text-slate-500"> · {r.subject_name}</span>}
                    <div className="max-w-xs truncate text-xs text-slate-500">{r.description}</div>
                  </td>
                  <td className="pr-2">{r.faculty_name || <span className="text-slate-400">Anyone</span>}</td>
                  <td className="pr-2"><StatusBadge status={r.status} />{r.response_count > 0 && <span className="ml-1 text-xs text-slate-400">{r.response_count} repl{r.response_count === 1 ? "y" : "ies"}</span>}</td>
                  <td className="whitespace-nowrap text-xs text-slate-500">{fmt(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && <NewQuery onCancel={() => setCreating(false)}
        onDone={() => { setCreating(false); setMsg("Query submitted. You will be notified when someone responds."); load(); }} />}
      {threadId && <QueryThread queryId={threadId} onClose={() => setThreadId(null)} onChanged={load} />}
    </div>
  );
}
