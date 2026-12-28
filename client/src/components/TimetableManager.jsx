import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import { Alert, EmptyState } from "./UiPrimitives";
import {
  IconAlertTriangle,
  IconCalendar,
  IconCheckCircle,
  IconClose,
  IconGrid,
  IconPlus,
  IconTrash,
} from "./Icons";

const DAYS = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
];
const SHORT_DAYS = { 1: "Mon", 2: "Tue", 3: "Wed", 4: "Thu", 5: "Fri", 6: "Sat" };
const DEPT_STYLES = {
  CSE: "border-royal-200/80 bg-royal-50/75 hover:border-royal-400 hover:bg-royal-50",
  ECE: "border-teal-200/80 bg-teal-50/75 hover:border-teal-400 hover:bg-teal-50",
  ME: "border-amber-200/80 bg-amber-50/75 hover:border-amber-400 hover:bg-amber-50",
};
const EMPTY = { faculty_id: "", subject_id: "", day_of_week: 1, period: 1, class_name: "", room: "" };

const errText = (err) => {
  const d = err.response?.data?.detail;
  if (!err.response) return "Cannot reach the server.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => `${x.loc?.slice(-1)[0]}: ${x.msg}`).join(". ");
  return "Something went wrong.";
};

export default function TimetableManager({ readOnly = false }) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const isFaculty = user?.role === "FACULTY";
  const canEdit = !readOnly && (user?.role === "HOD" || isSuperAdmin);

  const [slots, setSlots] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [filter, setFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [mode, setMode] = useState("weekly"); // "weekly" | "daily"
  const [selectedDay, setSelectedDay] = useState(() => {
    const wd = new Date().getDay();
    return wd >= 1 && wd <= 6 ? wd : 1;
  });
  const [form, setForm] = useState(null);
  const [newSubject, setNewSubject] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const loadSlots = useCallback(async () => {
    try {
      const params = {};
      if (!isFaculty && filter) params.faculty_id = filter;
      if (isSuperAdmin && deptFilter) params.department = deptFilter;
      const { data } = await api.get("/api/timetable", { params });
      setSlots(data);
    } catch (err) {
      setError(errText(err));
    }
  }, [filter, deptFilter, isFaculty, isSuperAdmin]);

  const loadConflicts = useCallback(() => {
    if (isFaculty) return;
    api
      .get("/api/timetable/conflicts", {
        params: isSuperAdmin && deptFilter ? { department: deptFilter } : {},
      })
      .then((r) => setConflicts(r.data))
      .catch(() => {});
  }, [isFaculty, isSuperAdmin, deptFilter]);

  async function loadSubjects() {
    const { data } = await api.get("/api/subjects");
    setSubjects(data);
    return data;
  }

  useEffect(() => {
    if (!isFaculty) {
      api.get("/api/users").then((r) => setFaculty(r.data.filter((u) => u.role === "FACULTY"))).catch(() => {});
    }
    api.get("/api/subjects").then((r) => setSubjects(r.data)).catch(() => {});
  }, [isFaculty]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadSlots();
      loadConflicts();
    }, 0);
    return () => clearTimeout(t);
  }, [loadSlots, loadConflicts]);

  const departments = useMemo(() => {
    const set = new Set();
    faculty.forEach((f) => { if (f.department) set.add(f.department); });
    subjects.forEach((s) => { if (s.department) set.add(s.department); });
    return Array.from(set).sort();
  }, [faculty, subjects]);

  const filteredFaculty = useMemo(
    () => (deptFilter ? faculty.filter((f) => f.department === deptFilter) : faculty),
    [faculty, deptFilter]
  );

  const maxPeriod = Math.max(6, ...slots.map((s) => s.period));
  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  const dailySlots = useMemo(
    () =>
      slots
        .filter((s) => s.day_of_week === selectedDay)
        .sort((a, b) => a.period - b.period || (a.room || "").localeCompare(b.room || "")),
    [slots, selectedDay]
  );

  function openAdd(day = selectedDay, period = 1) {
    if (!canEdit) return;
    setFormError(""); setMsg(""); setConfirmDelete(false); setNewSubject(null);
    setForm({ ...EMPTY, faculty_id: filter ? Number(filter) : "", day_of_week: day, period });
  }

  function openEdit(s) {
    if (!canEdit) return;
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
      const { data } = await api.post("/api/subjects", {
        code: newSubject.code,
        name: newSubject.name,
        department: deptFilter || null,
      });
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
      loadConflicts();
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
      loadConflicts();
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
            <h2 className="font-display text-sm font-bold text-navy-900">
              {mode === "weekly" ? "Weekly Timetable" : "Daily Timetable"}
            </h2>
            <p className="text-xs text-slate-500">
              {slots.length} lecture slot{slots.length === 1 ? "" : "s"}
              {isFaculty
                ? " assigned to you"
                : isSuperAdmin
                ? deptFilter
                  ? ` in ${deptFilter}`
                  : " across all departments"
                : ` in ${user?.department || "your"} department`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Weekly / Daily toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode("weekly")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                mode === "weekly" ? "bg-white text-navy-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setMode("daily")}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                mode === "daily" ? "bg-white text-navy-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Daily
            </button>
          </div>

          {canEdit && (
            <button type="button" onClick={() => openAdd()} className="btn-primary py-1.5 text-xs">
              <IconPlus size={14} />
              Add lecture
            </button>
          )}
        </div>
      </div>

      {/* Filters + Conflict Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin ? (
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setFilter("");
              }}
              className="portal-input w-auto py-1.5 text-xs font-medium"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          ) : (
            <span className="inline-flex items-center rounded-lg bg-navy-900/5 px-3 py-1.5 text-xs font-semibold text-navy-900">
              {user?.department ? `${user.department} Department` : "Assigned Schedule"}
            </span>
          )}

          {!isFaculty && (
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="portal-input w-auto py-1.5 text-xs font-medium"
            >
              <option value="">All faculty in scope</option>
              {filteredFaculty.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
            </select>
          )}

          {(filter || (isSuperAdmin && deptFilter)) && (
            <button
              type="button"
              onClick={() => { setFilter(""); setDeptFilter(""); }}
              className="btn-secondary px-2.5 py-1.5 text-xs"
            >
              Clear
            </button>
          )}
        </div>

        {/* Live conflict detection status */}
        {!isFaculty && (conflicts.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
            <IconCheckCircle size={13} />
            No scheduling conflicts
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/80">
            <IconAlertTriangle size={13} />
            {conflicts.length} conflict{conflicts.length === 1 ? "" : "s"} detected
          </span>
        ))}
      </div>

      {(error || msg || conflicts.length > 0) && (
        <div className="space-y-2 px-5 pt-4">
          {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
          {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
          {conflicts.length > 0 && (
            <Alert type="warning">
              <div className="space-y-1">
                <p className="font-semibold">Scheduling conflicts found:</p>
                {conflicts.map((c, idx) => (
                  <p key={idx} className="text-xs">
                    {SHORT_DAYS[c.day_of_week]} Period {c.period} — {c.detail}
                  </p>
                ))}
              </div>
            </Alert>
          )}
        </div>
      )}

      {/* WEEKLY VIEW */}
      {mode === "weekly" && (
        <div className="overflow-x-auto p-4 sm:p-5">
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full min-w-[760px] table-fixed border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-left">
                  <th className="w-16 border-b border-r border-slate-200 px-3 py-3 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Per.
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
                  <tr key={p}>
                    <td className="border-b border-r border-slate-200 bg-slate-50/50 px-2 py-2 text-center align-middle">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-white text-xs font-bold text-navy-900 shadow-xs ring-1 ring-slate-200/80 tabular-nums">
                        {p}
                      </span>
                    </td>
                    {DAYS.map(([d]) => {
                      const here = cell(d, p);
                      return (
                        <td
                          key={d}
                          className="h-[78px] border-b border-r border-slate-200/80 bg-white p-1.5 align-top last:border-r-0"
                        >
                          <div className="flex h-full flex-col gap-1">
                            {here.map((s) => (
                              <button
                                type="button"
                                key={s.id}
                                onClick={() => openEdit(s)}
                                className={`block w-full rounded-lg border px-2 py-1.5 text-left transition-all hover:shadow-xs ${
                                  DEPT_STYLES[s.department] ||
                                  "border-slate-200 bg-slate-50 hover:border-slate-300"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-xs font-bold text-navy-900">
                                    {s.subject_code}
                                  </span>
                                  <span className="shrink-0 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                    {s.class_name}
                                  </span>
                                </div>
                                {!filter && (
                                  <span className="mt-0.5 block truncate text-[11px] font-medium text-slate-600">
                                    {s.faculty_name}
                                  </span>
                                )}
                                <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px] text-slate-500">
                                  <span className="truncate">{s.room ? `Room ${s.room}` : "TBA"}</span>
                                  {s.department && (
                                    <span className="font-semibold text-slate-500">{s.department}</span>
                                  )}
                                </div>
                              </button>
                            ))}
                            {filter && here.length === 0 && (
                              <button
                                type="button"
                                onClick={() => openAdd(d, p)}
                                aria-label={`Add lecture on ${SHORT_DAYS[d]} period ${p}`}
                                className="flex h-full min-h-[58px] w-full items-center justify-center rounded-lg border border-dashed border-transparent text-slate-300 transition-colors hover:border-royal-300 hover:bg-royal-50/50 hover:text-royal-600"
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
          {departments.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
              <span className="font-semibold text-slate-600">Departments:</span>
              {departments.map((d) => (
                <span key={d} className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-sm border ${
                      DEPT_STYLES[d]?.split(" ").slice(0, 2).join(" ") || "border-slate-300 bg-slate-100"
                    }`}
                  />
                  {d}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DAILY VIEW */}
      {mode === "daily" && (
        <div className="p-5">
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {DAYS.map(([d, label]) => (
              <button
                type="button"
                key={d}
                onClick={() => setSelectedDay(d)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                  selectedDay === d
                    ? "bg-navy-900 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {dailySlots.length === 0 ? (
            <EmptyState
              icon={<IconCalendar size={22} />}
              title={`No lectures on ${DAYS.find(([d]) => d === selectedDay)?.[1]}`}
              description="Try selecting another day or click Add lecture to schedule a slot."
            />
          ) : (
            <div className="space-y-2.5">
              {dailySlots.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => openEdit(s)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-royal-300 hover:bg-royal-50/30 hover:shadow-xs"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-navy-900/5 text-navy-900">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        Period
                      </span>
                      <span className="text-base font-bold leading-none tabular-nums">{s.period}</span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-navy-900">
                          {s.subject_code} · {s.subject_name}
                        </span>
                        {s.department && (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {s.department}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {s.faculty_name} · Class <strong className="text-slate-700">{s.class_name}</strong>
                      </p>
                    </div>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                    {s.room ? `Room ${s.room}` : "Room TBA"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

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
                <p className="text-xs text-slate-500">
                  Faculty and classroom conflicts are checked automatically
                </p>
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
                      {f.name}{f.department ? ` (${f.department})` : ""}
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
                      {s.code} · {s.name}{s.department ? ` (${s.department})` : ""}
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
                      <option key={d} value={d}>{label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="portal-label">Period</label>
                  <select value={form.period} onChange={set("period")} className="portal-input tabular-nums">
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => (
                      <option key={p} value={p}>Period {p}</option>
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
                    placeholder="e.g. TE-CSE-A"
                    className="portal-input"
                  />
                </div>
                <div>
                  <label className="portal-label">Room (optional)</label>
                  <input
                    value={form.room}
                    onChange={set("room")}
                    maxLength={30}
                    placeholder="e.g. C-301"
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
