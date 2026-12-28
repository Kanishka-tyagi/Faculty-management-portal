import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import StatusBadge from "./StatusBadge";
import QueryThread from "./QueryThread";
import useDebounced from "../useDebounced";
import { fmt, errText } from "../format";
import { Alert, Avatar, EmptyState, LoadingRows } from "./UiPrimitives";
import { IconClose, IconMessage, IconPlus, IconSearch, IconSend } from "./Icons";

const FILTERS = [
  ["", "All"],
  ["SUBMITTED", "New"],
  ["IN_PROGRESS", "In progress"],
  ["RESPONDED", "Responded"],
  ["CLOSED", "Closed"],
];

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

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!f.category) { setError("Please choose a category."); return; }
    if (f.description.trim().length < 10) {
      setError("Please describe your query in at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/api/queries", {
        category: f.category,
        description: f.description,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
              <IconMessage size={19} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">New academic query</h3>
              <p className="text-xs text-slate-500">Ask a question to faculty or the HOD</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <IconClose size={16} />
          </button>
        </div>

        {error && <div className="mb-4"><Alert type="error">{error}</Alert></div>}

        <div className="space-y-4">
          <div>
            <label className="portal-label">Category</label>
            <select value={f.category} onChange={set("category")} className="portal-input">
              <option value="">Select category...</option>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>

          <div>
            <label className="portal-label">Subject (optional)</label>
            <select value={f.subject_id} onChange={set("subject_id")} className="portal-input">
              <option value="">Not subject specific</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="portal-label">Address to (optional)</label>
            <select value={f.faculty_id} onChange={set("faculty_id")} className="portal-input">
              <option value="">Anyone (HOD or any faculty can answer)</option>
              {faculty.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="portal-label">Your question</label>
            <textarea
              rows={5}
              maxLength={1000}
              value={f.description}
              onChange={set("description")}
              className="portal-input resize-none"
              placeholder="Describe your academic query clearly..."
            />
            <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
              {f.description.length}/1000
            </p>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={onCancel} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-primary">
              <IconSend size={14} />
              {busy ? "Submitting..." : "Submit query"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

export default function QueriesPanel({ openId, onOpened, onChanged, title = "Queries" }) {
  const { user } = useAuth();
  const student = user.role === "STUDENT";
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const dSearch = useDebounced(search);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [threadId, setThreadId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/queries", {
        params: { ...(filter ? { status: filter } : {}), ...(dSearch ? { q: dSearch } : {}) },
      });
      setRows(data);
    } catch (err) {
      setError(errText(err));
    } finally {
      setLoading(false);
    }
  }, [filter, dSearch]);

  useEffect(() => {
    const t = setTimeout(() => { load(); }, 0);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    if (!openId) return;
    const t = setTimeout(() => {
      setThreadId(openId);
      onOpened?.();
    }, 0);
    return () => clearTimeout(t);
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

  function handleChanged() {
    load();
    onChanged?.();
  }

  return (
    <div className="portal-card overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
            <IconMessage size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">
              {student ? "My queries" : title}
            </h2>
            <p className="text-xs text-slate-500">
              Click any row to open the conversation thread
            </p>
          </div>
        </div>

        {student && (
          <button
            type="button"
            onClick={() => { setMsg(""); setCreating(true); }}
            className="btn-primary py-1.5 text-xs"
          >
            <IconPlus size={14} />
            New query
          </button>
        )}
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
            <IconSearch size={15} />
          </span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search queries..."
            className="portal-input py-1.5 pl-9 text-xs"
          />
        </div>
        <div className="inline-flex flex-wrap rounded-xl bg-slate-200/60 p-1">
          {FILTERS.map(([k, label]) => (
            <button
              type="button"
              key={label}
              onClick={() => setFilter(k)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                filter === k
                  ? "bg-white text-navy-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {(error || msg) && (
        <div className="space-y-2 px-5 pt-4">
          {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
          {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
        </div>
      )}

      {loading ? (
        <LoadingRows count={4} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconMessage size={24} />}
          title={student ? "No queries yet" : "No queries found"}
          description={
            student
              ? "Have an academic question? Click New query to reach out to your faculty."
              : "No queries match your current filter or search."
          }
          action={
            student && (
              <button
                type="button"
                onClick={() => { setMsg(""); setCreating(true); }}
                className="btn-primary py-1.5 text-xs"
              >
                <IconPlus size={14} />
                Ask a question
              </button>
            )
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="portal-table">
            <thead>
              <tr>
                {!student && <th>Student</th>}
                <th>Query Details</th>
                <th>{student ? "Asked To" : "Assigned To"}</th>
                <th>Status</th>
                <th className="text-right">Last Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setThreadId(r.id)}
                  className="cursor-pointer hover:bg-royal-50/40"
                >
                  {!student && (
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={r.student_name} role="STUDENT" size="sm" />
                        <span className="font-semibold text-slate-800 whitespace-nowrap">
                          {r.student_name}
                        </span>
                      </div>
                    </td>
                  )}
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-navy-900">{r.category}</span>
                      {r.subject_name && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {r.subject_name}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 max-w-sm truncate text-xs text-slate-500">
                      {r.description}
                    </p>
                  </td>
                  <td className="whitespace-nowrap">
                    {r.faculty_name ? (
                      <span className="font-medium text-slate-700">{r.faculty_name}</span>
                    ) : (
                      <span className="text-xs text-slate-400">Anyone</span>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={r.status} />
                      {r.response_count > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 tabular-nums">
                          <IconMessage size={11} />
                          {r.response_count}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-right text-xs text-slate-500 tabular-nums">
                    {fmt(r.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <NewQuery
          onCancel={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            setMsg("Query submitted. You will be notified when someone responds.");
            handleChanged();
          }}
        />
      )}

      {threadId && (
        <QueryThread
          queryId={threadId}
          onClose={() => setThreadId(null)}
          onChanged={handleChanged}
        />
      )}
    </div>
  );
}
