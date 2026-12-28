import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import { errText } from "../format";
import { Alert, EmptyState, LoadingRows } from "./UiPrimitives";
import { IconCalendar, IconClose, IconPlus, IconTrash } from "./Icons";

const TYPE_META = {
  HOLIDAY: { label: "Holiday", pill: "bg-emerald-50 text-emerald-800 ring-emerald-200", dateBg: "bg-emerald-600" },
  EXAM: { label: "Exam", pill: "bg-rose-50 text-rose-800 ring-rose-200", dateBg: "bg-rose-600" },
  EVENT: { label: "Event", pill: "bg-royal-50 text-royal-800 ring-royal-200", dateBg: "bg-royal-700" },
  DEADLINE: { label: "Deadline", pill: "bg-amber-50 text-amber-800 ring-amber-200", dateBg: "bg-amber-600" },
};

const FILTERS = [
  ["", "All"],
  ["HOLIDAY", "Holidays"],
  ["EXAM", "Exams"],
  ["EVENT", "Events"],
  ["DEADLINE", "Deadlines"],
];

const EMPTY = { title: "", event_type: "EVENT", start_date: "", end_date: "", description: "" };

function dateParts(iso) {
  const d = new Date(iso + "T00:00:00");
  return {
    day: String(d.getDate()).padStart(2, "0"),
    mon: d.toLocaleString([], { month: "short" }).toUpperCase(),
    year: d.getFullYear(),
  };
}

export default function CalendarPanel({ readOnly = false }) {
  const { user } = useAuth();
  const canEdit = !readOnly && user?.role === "HOD";
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/calendar", {
        params: filter ? { event_type: filter } : {},
      });
      setEvents(data);
      setError("");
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

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setFormError("");
    if (form.title.trim().length < 2 || !form.start_date || !form.end_date) {
      return setFormError("Please enter a title, start date, and end date.");
    }
    if (form.end_date < form.start_date) {
      return setFormError("End date cannot be before start date.");
    }
    setBusy(true);
    try {
      const payload = {
        title: form.title.trim(),
        event_type: form.event_type,
        start_date: form.start_date,
        end_date: form.end_date,
        description: form.description.trim() || null,
      };
      if (form.id) {
        await api.patch(`/api/calendar/${form.id}`, payload);
        setMsg("Calendar event updated.");
      } else {
        await api.post("/api/calendar", payload);
        setMsg("Calendar event added.");
      }
      setForm(null);
      load();
    } catch (err) {
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    setError(""); setMsg("");
    try {
      await api.delete(`/api/calendar/${id}`);
      setMsg("Calendar event removed.");
      load();
    } catch (err) {
      setError(errText(err));
    }
  }

  return (
    <div className="portal-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
            <IconCalendar size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">Academic Calendar</h2>
            <p className="text-xs text-slate-500">
              Holidays, examinations, department meetings, and key deadlines
            </p>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => { setFormError(""); setForm({ ...EMPTY }); }}
            className="btn-primary py-1.5 text-xs"
          >
            <IconPlus size={14} />
            Add event
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/50 px-5 py-3">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-200/60 p-1">
          {FILTERS.map(([k, label]) => (
            <button
              type="button"
              key={label}
              onClick={() => setFilter(k)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-all ${
                filter === k ? "bg-white text-navy-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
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
      ) : events.length === 0 ? (
        <EmptyState
          icon={<IconCalendar size={24} />}
          title="No calendar events"
          description="No holidays, exams, or events match the selected filter."
        />
      ) : (
        <div className="grid gap-4 p-5 md:grid-cols-2">
          {events.map((ev) => {
            const meta = TYPE_META[ev.event_type] || TYPE_META.EVENT;
            const dp = dateParts(ev.start_date);
            const multiDay = ev.end_date !== ev.start_date;
            return (
              <div
                key={ev.id}
                className="flex items-start gap-4 rounded-xl border border-slate-200/90 bg-white p-4 transition-all hover:border-slate-300 hover:shadow-xs"
              >
                <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl text-white shadow-xs ${meta.dateBg}`}>
                  <span className="text-[10px] font-semibold tracking-wider opacity-90">{dp.mon}</span>
                  <span className="text-lg font-bold leading-tight tabular-nums">{dp.day}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${meta.pill}`}>
                      {meta.label}
                    </span>
                    {ev.is_demo && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                        Demo
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-navy-900">{ev.title}</h3>
                  <p className="mt-0.5 text-xs font-medium text-slate-500 tabular-nums">
                    {multiDay ? `${ev.start_date} → ${ev.end_date}` : ev.start_date}
                  </p>
                  {ev.description && (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{ev.description}</p>
                  )}
                  {canEdit && (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError("");
                          setForm({
                            id: ev.id,
                            title: ev.title,
                            event_type: ev.event_type,
                            start_date: ev.start_date,
                            end_date: ev.end_date,
                            description: ev.description || "",
                          });
                        }}
                        className="text-xs font-semibold text-royal-700 hover:underline"
                      >
                        Edit
                      </button>
                      <span className="text-slate-300">·</span>
                      <button
                        type="button"
                        onClick={() => remove(ev.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                      >
                        <IconTrash size={12} />
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
          <form
            onSubmit={save}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
          >
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  {form.id ? "Edit event" : "Add calendar event"}
                </h3>
                <p className="text-xs text-slate-500">Visible across HOD, faculty, and student portals</p>
              </div>
              <button
                type="button"
                onClick={() => setForm(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <IconClose size={16} />
              </button>
            </div>

            {formError && <div className="mb-4"><Alert type="error">{formError}</Alert></div>}

            <div className="space-y-4">
              <div>
                <label className="portal-label">Title</label>
                <input
                  value={form.title}
                  onChange={set("title")}
                  placeholder="e.g. Mid-Semester Examinations"
                  className="portal-input"
                />
              </div>
              <div>
                <label className="portal-label">Type</label>
                <select value={form.event_type} onChange={set("event_type")} className="portal-input">
                  <option value="HOLIDAY">Holiday</option>
                  <option value="EXAM">Exam</option>
                  <option value="EVENT">Event</option>
                  <option value="DEADLINE">Deadline</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="portal-label">Start date</label>
                  <input type="date" value={form.start_date} onChange={set("start_date")} className="portal-input tabular-nums" />
                </div>
                <div>
                  <label className="portal-label">End date</label>
                  <input type="date" min={form.start_date || undefined} value={form.end_date} onChange={set("end_date")} className="portal-input tabular-nums" />
                </div>
              </div>
              <div>
                <label className="portal-label">Description (optional)</label>
                <textarea rows={3} maxLength={500} value={form.description} onChange={set("description")} className="portal-input resize-none" />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setForm(null)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? "Saving..." : "Save event"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
