import { useEffect, useState } from "react";
import api from "../api";

const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"]];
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
  const [form, setForm] = useState(null);       // null = closed; otherwise the slot being added/edited
  const [newSubject, setNewSubject] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");       // page-level
  const [formError, setFormError] = useState(""); // inside the dialog
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadSlots() {
    try {
      const { data } = await api.get("/api/timetable", { params: filter ? { faculty_id: filter } : {} });
      setSlots(data);
    } catch (err) { setError(errText(err)); }
  }
  async function loadSubjects() {
    const { data } = await api.get("/api/subjects");
    setSubjects(data);
    return data;
  }

  useEffect(() => {
    api.get("/api/users").then((r) => setFaculty(r.data.filter((u) => u.role === "FACULTY"))).catch(() => {});
    loadSubjects().catch(() => {});
  }, []);
  useEffect(() => { loadSlots(); }, [filter]);

  const maxPeriod = Math.max(8, ...slots.map((s) => s.period));
  const periods = Array.from({ length: maxPeriod }, (_, i) => i + 1);

  function openAdd(day = 1, period = 1) {
    setFormError(""); setMsg(""); setConfirmDelete(false); setNewSubject(null);
    setForm({ ...EMPTY, faculty_id: filter ? Number(filter) : "", day_of_week: day, period });
  }
  function openEdit(s) {
    setFormError(""); setMsg(""); setConfirmDelete(false); setNewSubject(null);
    setForm({ id: s.id, faculty_id: s.faculty_id, subject_id: s.subject_id, day_of_week: s.day_of_week,
              period: s.period, class_name: s.class_name, room: s.room || "" });
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function addSubject() {
    setFormError("");
    try {
      const { data } = await api.post("/api/subjects", { code: newSubject.code, name: newSubject.name });
      await loadSubjects();
      setForm({ ...form, subject_id: data.id });
      setNewSubject(null);
    } catch (err) { setFormError(errText(err)); }
  }

  async function save(e) {
    e.preventDefault();
    setFormError("");
    if (!form.faculty_id || !form.subject_id || !form.class_name.trim()) {
      setFormError("Please choose a faculty member and subject, and enter the class.");
      return;
    }
    const body = {
      faculty_id: Number(form.faculty_id), subject_id: Number(form.subject_id),
      day_of_week: Number(form.day_of_week), period: Number(form.period),
      class_name: form.class_name.trim(), room: form.room.trim() || null,
    };
    setBusy(true);
    try {
      const { data } = form.id
        ? await api.patch(`/api/timetable/${form.id}`, body)
        : await api.post("/api/timetable", body);
      setMsg(`Lecture ${form.id ? "updated" : "added"}.` + (data.substitutions_created
        ? ` ${data.substitutions_created} lecture(s) fall inside an approved leave, so substitutes were suggested. Review them in the Substitutions tab.` : ""));
      setForm(null);
      loadSlots();
    } catch (err) { setFormError(errText(err)); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setFormError("");
    try {
      await api.delete(`/api/timetable/${form.id}`);
      setMsg("Lecture deleted.");
      setForm(null);
      loadSlots();
    } catch (err) { setFormError(errText(err)); setConfirmDelete(false); }
    finally { setBusy(false); }
  }

  const cell = (day, period) => slots.filter((s) => s.day_of_week === day && s.period === period);
  const input = "w-full rounded border border-slate-300 px-3 py-2 text-sm";

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Timetable</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select value={filter} onChange={(e) => setFilter(e.target.value)}
            className="rounded border border-slate-300 px-3 py-1.5">
            <option value="">All faculty</option>
            {faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <button onClick={() => openAdd()}
            className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700">+ Add lecture</button>
        </div>
      </div>

      {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      {msg && <div className="mb-3 rounded bg-green-50 px-3 py-2 text-sm text-green-700">{msg}</div>}
      {filter && <p className="mb-2 text-xs text-slate-500">Click an empty cell to add a lecture, or a lecture to edit it.</p>}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="w-14 border-b p-2">Period</th>
              {DAYS.map(([d, label]) => <th key={d} className="border-b p-2">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {periods.map((p) => (
              <tr key={p}>
                <td className="border-b p-2 font-medium text-slate-500">{p}</td>
                {DAYS.map(([d]) => {
                  const here = cell(d, p);
                  return (
                    <td key={d} className="h-14 border-b border-l p-1 align-top">
                      {here.map((s) => (
                        <button key={s.id} onClick={() => openEdit(s)}
                          className="mb-1 block w-full rounded bg-indigo-50 px-2 py-1 text-left hover:bg-indigo-100">
                          <span className="font-medium">{s.subject_code}</span>
                          <span className="text-slate-600"> · {s.class_name}</span>
                          {!filter && <span className="block text-xs text-slate-500">{s.faculty_name}</span>}
                          {s.room && <span className="block text-xs text-slate-400">{s.room}</span>}
                        </button>
                      ))}
                      {filter && here.length === 0 && (
                        <button onClick={() => openAdd(d, p)} aria-label="Add lecture"
                          className="h-full w-full rounded text-slate-300 hover:bg-slate-50 hover:text-indigo-500">+</button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={save} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-lg">
            <h3 className="mb-3 text-lg font-semibold">{form.id ? "Edit lecture" : "Add lecture"}</h3>
            {formError && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}

            <label className="mb-1 block text-sm font-medium">Faculty</label>
            <select value={form.faculty_id} onChange={set("faculty_id")} className={`${input} mb-3`}>
              <option value="">Select...</option>
              {faculty.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>

            <label className="mb-1 block text-sm font-medium">Subject</label>
            <select value={form.subject_id} onChange={set("subject_id")} className={`${input} mb-1`}>
              <option value="">Select...</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}
            </select>
            {newSubject ? (
              <div className="mb-3 mt-2 flex gap-2">
                <input placeholder="Code" value={newSubject.code} onChange={(e) => setNewSubject({ ...newSubject, code: e.target.value })} className="w-24 rounded border border-slate-300 px-2 py-1.5 text-sm" />
                <input placeholder="Subject name" value={newSubject.name} onChange={(e) => setNewSubject({ ...newSubject, name: e.target.value })} className="flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm" />
                <button type="button" onClick={addSubject} className="rounded bg-slate-800 px-3 text-sm text-white">Add</button>
              </div>
            ) : (
              <button type="button" onClick={() => setNewSubject({ code: "", name: "" })}
                className="mb-3 text-xs text-indigo-600 hover:underline">+ New subject</button>
            )}

            <div className="mb-3 grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Day</label>
                <select value={form.day_of_week} onChange={set("day_of_week")} className={input}>
                  {DAYS.map(([d, label]) => <option key={d} value={d}>{label}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Period</label>
                <select value={form.period} onChange={set("period")} className={input}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Class</label>
                <input value={form.class_name} onChange={set("class_name")} maxLength={30} placeholder="e.g. SE-A" className={input} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Room (optional)</label>
                <input value={form.room} onChange={set("room")} maxLength={30} className={input} />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                {form.id && (confirmDelete ? (
                  <button type="button" onClick={remove} disabled={busy}
                    className="rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Yes, delete</button>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)}
                    className="rounded border border-red-300 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50">Delete</button>
                ))}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setForm(null)}
                  className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
                <button disabled={busy}
                  className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
                  {busy ? "Saving..." : "Save"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
