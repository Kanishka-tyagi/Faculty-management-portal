import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { Alert } from "./UiPrimitives";
import { IconClose, IconGrid, IconPlus, IconTrash } from "./Icons";

const DAYS = [[1, "Monday"], [2, "Tuesday"], [3, "Wednesday"], [4, "Thursday"], [5, "Friday"], [6, "Saturday"]];
const SHORT_DAYS = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
const EMPTY = { faculty_id: "", subject_id: "", day_of_week: 1, period: 1, class_name: "", room: "" };

const errText = (err) => {
  const d = err.response?.data?.detail;
  if (!err.response) return "Cannot reach the server.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => `${x.loc?.slice(-1)[0]}: ${x.msg}`).join(". ");
  return "Something went wrong.";
};

export default function TimetableManager() {
  const [slots, setSlots] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [filter, setFilter] = useState("");
  const [form, setForm] = useState(null);
  const [newSubject, setNewSubject] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSlots = useCallback(async () => {
    try {
      const { data } = await api.get("/api/timetable", { params: filter ? { faculty_id: filter } : {} });
      setSlots(data);
    } catch (err) {
      setError(errText(err));
    }
  }, [filter]);

  async function loadSubjects() {
    const { data } = await api.get("/api/subjects");
    setSubjects(data);
    return data;
  }

  useEffect(() => {
    api.get("/api/users").then((r) => setFaculty(r.data.filter((u) => u.role === "FACULTY"))).catch(() => {});
    api.get("/api/subjects").then((r) => setSubjects(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { loadSlots(); }, 0);
    return () => clearTimeout(t);
  }, [loadSlots]);

  const maxPeriod = Math.max(8, ...slots.map((s) => s.period));
  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  function openAdd(day = 1, period = 1) {
    setFormError(""); setMsg(""); setConfirmDelete(false); setNewSubject(null);
    setForm({ ...EMPTY, faculty_id: filter ? Number(filter) : "", day_of_week: day, period });
  }

  function openEdit(s) {
    setFormError(""); setMsg(""); setConfirmDelete(false); setNewSubject(null);
    setForm({
      id: s.id,
      faculty_id: s.faculty_id,
      subject_id: s.subject_id,
      day_of_week: s.day_of_week,
      period: s.period,
      class_name: s.class_name,
      room: s.room || "",
    });
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function addSubject() {
    setFormError("");
    try {
      const { data } = await api.post("/api/subjects", { code: newSubject.code, name: newSubject.name });
      await loadSubjects();
      setForm({ ...form, subject_id: data.id });
      setNewSubject(null);
    } catch (err) {
      setFormError(errText(err));
    }
  }

  async function save(e) {
    e.preventDefault();
    setFormError("");
    if (!form.faculty_id || !form.subject_id || !form.class_name.trim()) {
      setFormError("Please choose a faculty member and subject, and enter the class.");
      return;
    }
    const body = {
      faculty_id: Number(form.faculty_id),
      subject_id: Number(form.subject_id),
      day_of_week: Number(form.day_of_week),
      period: Number(form.period),
      class_name: form.class_name.trim(),
      room: form.room.trim() || null,
    };
    setBusy(true);
    try {
      const { data } = form.id
        ? await api.patch(`/api/timetable/${form.id}`, body)
        : await api.post("/api/timetable", body);
      setMsg(
        `Lecture ${form.id ? "updated" : "added"}.` +
          (data.substitutions_created
            ? ` ${data.substitutions_created} lecture(s) fall inside an approved leave, so substitutes were suggested. Review them in the Substitutions tab.`
            : "")
      );
      setForm(null);
      loadSlots();
    } catch (err) {
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true); setFormError("");
    try {
      await api.delete(`/api/timetable/${form.id}`);
      setMsg("Lecture deleted.");
      setForm(null);
      loadSlots();
    } catch (err) {
      setFormError(errText(err));
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  }

  const cell = (day, period) => slots.filter((s) => s.day_of_week === day && s.period === period);

  return (
    <div className="portal-card overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900/5 text-navy-900">
            <IconGrid size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">Weekly Timetable</h2>
            <p className="text-xs text-slate-500">
              {filter
                ? "Click an empty slot to add a lecture, or a lecture card to edit."
                : `${slots.length} scheduled lecture slot${slots.length === 1 ? "" : "s"} across all faculty`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="portal-input w-auto py-1.5 text-xs font-medium"
          >
            <option value="">All faculty members</option>
            {faculty.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => openAdd()} className="btn-primary py-1.5 text-xs">
            <IconPlus size={14} />
            Add lecture
          </button>
        </div>
      </div>

      {(error || msg) && (
        <div className="space-y-2 px-5 pt-4">
          {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
          {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
        </div>
      )}

      {/* Timetable Grid */}
      <div className="overflow-x-auto p-4 sm:p-5">
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full min-w-[720px] table-fixed border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="w-20 border-b border-r border-slate-200 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Period
                </th>
                {DAYS.map(([d, label]) => (
                  <th
                    key={d}
                    className="border-b border-r border-slate-200 px-3 py-3 text-[11px] font-semibold uppercase tracking-wider text-slate-600 last:border-r-0"
                  >
                    <span className="hidden sm:inline">{label}</span>
                    <span className="sm:hidden">{SHORT_DAYS[d]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => (
                <tr key={p} className="last:border-b-0">
                  <td className="border-b border-r border-slate-200 bg-slate-50/50 px-3 py-2 text-center align-middle">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-xs font-bold text-navy-900 shadow-xs ring-1 ring-slate-200/80 tabular-nums">
                      {p}
                    </span>
                  </td>
                  {DAYS.map(([d]) => {
                    const here = cell(d, p);
                    return (
                      <td
                        key={d}
                        className="h-[74px] border-b border-r border-slate-200/80 bg-white p-1.5 align-top last:border-r-0"
                      >
                        <div className="flex h-full flex-col gap-1">
                          {here.map((s) => (
                            <button
                              type="button"
                              key={s.id}
                              onClick={() => openEdit(s)}
                              className="group block w-full rounded-lg border border-royal-200/70 bg-royal-50/75 px-2.5 py-1.5 text-left transition-all hover:border-royal-400 hover:bg-royal-50 hover:shadow-xs"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-xs font-bold text-navy-900">
                                  {s.subject_code}
                                </span>
                                <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-royal-800">
                                  {s.class_name}
                                </span>
                              </div>
                              {!filter && (
                                <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-600">
                                  {s.faculty_name}
                                </span>
                              )}
                              {s.room && (
                                <span className="block truncate text-[10px] text-slate-400">
                                  Room {s.room}
                                </span>
                              )}
                            </button>
                          ))}
                          {filter && here.length === 0 && (
                            <button
                              type="button"
                              onClick={() => openAdd(d, p)}
                              aria-label={`Add lecture on ${SHORT_DAYS[d]} period ${p}`}
                              className="flex h-full min-h-[56px] w-full items-center justify-center rounded-lg border border-dashed border-transparent text-slate-300 transition-colors hover:border-royal-300 hover:bg-royal-50/50 hover:text-royal-600"
                            >
                              <IconPlus size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Lecture Modal */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
          <form
            onSubmit={save}
            role="dialog"
            aria-modal="true"
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  {form.id ? "Edit lecture slot" : "Add lecture slot"}
                </h3>
                <p className="text-xs text-slate-500">Assign faculty, subject, day, and period</p>
              </div>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <IconClose size={16} />
              </button>
            </div>

            {formError && <div className="mb-4"><Alert type="error">{formError}</Alert></div>}

            <div className="space-y-4">
              <div>
                <label className="portal-label">Faculty member</label>
                <select value={form.faculty_id} onChange={set("faculty_id")} className="portal-input">
                  <option value="">Select faculty...</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="portal-label">Subject</label>
                <select value={form.subject_id} onChange={set("subject_id")} className="portal-input">
                  <option value="">Select subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
                {newSubject ? (
                  <div className="mt-2.5 flex gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                    <input
                      placeholder="Code"
                      value={newSubject.code}
                      onChange={(e) => setNewSubject({ ...newSubject, code: e.target.value })}
                      className="portal-input w-24 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Subject name"
                      value={newSubject.name}
                      onChange={(e) => setNewSubject({ ...newSubject, name: e.target.value })}
                      className="portal-input flex-1 py-1.5 text-xs"
                    />
                    <button type="button" onClick={addSubject} className="btn-navy px-3 py-1.5 text-xs">
                      Add
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setNewSubject({ code: "", name: "" })}
                    className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-royal-700 hover:underline"
                  >
                    <IconPlus size={12} />
                    Create new subject
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="portal-label">Day</label>
                  <select value={form.day_of_week} onChange={set("day_of_week")} className="portal-input">
                    {DAYS.map(([d, label]) => (
                      <option key={d} value={d}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="portal-label">Period</label>
                  <select value={form.period} onChange={set("period")} className="portal-input tabular-nums">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>
                        Period {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="portal-label">Class</label>
                  <input
                    value={form.class_name}
                    onChange={set("class_name")}
                    maxLength={30}
                    placeholder="e.g. SE-A"
                    className="portal-input"
                  />
                </div>
                <div>
                  <label className="portal-label">Room (optional)</label>
                  <input
                    value={form.room}
                    onChange={set("room")}
                    maxLength={30}
                    placeholder="e.g. 304"
                    className="portal-input"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                <div>
                  {form.id &&
                    (confirmDelete ? (
                      <button
                        type="button"
                        onClick={remove}
                        disabled={busy}
                        className="btn-danger px-3 py-1.5 text-xs"
                      >
                        Yes, delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="btn-danger-outline"
                      >
                        <IconTrash size={13} />
                        Delete
                      </button>
                    ))}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setForm(null)} className="btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="btn-primary">
                    {busy ? "Saving..." : "Save lecture"}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
