import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import { errText } from "../format";
import { Alert, Avatar, EmptyState, LoadingRows } from "./UiPrimitives";
import { IconBook, IconCheckCircle, IconClock, IconSearch, IconUsers } from "./Icons";

const ATT_BADGE = {
  PRESENT: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  ON_LEAVE: "bg-amber-50 text-amber-800 ring-amber-200",
  ABSENT: "bg-rose-50 text-rose-800 ring-rose-200",
};

export default function FacultyDirectoryPanel() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const [subtab, setSubtab] = useState("profiles"); // "profiles" | "attendance"
  const [faculty, setFaculty] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [deptFilter, setDeptFilter] = useState("");
  const [availFilter, setAvailFilter] = useState("");
  const [search, setSearch] = useState("");
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const loadDirectory = useCallback(async () => {
    try {
      const [facRes, deptRes] = await Promise.all([
        api.get("/api/reports/faculty-directory"),
        api.get("/api/reports/departments"),
      ]);
      setFaculty(facRes.data);
      setDepartments(deptRes.data);
      setError("");
    } catch (err) {
      setError(errText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAttendance = useCallback(async () => {
    try {
      const params = {};
      if (isSuperAdmin && deptFilter) params.department = deptFilter;
      const { data } = await api.get("/api/attendance", { params });
      setAttendance(data);
    } catch (err) {
      setError(errText(err));
    }
  }, [deptFilter, isSuperAdmin]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadDirectory();
      loadAttendance();
    }, 0);
    return () => clearTimeout(t);
  }, [loadDirectory, loadAttendance]);

  async function markStatus(facultyId, status) {
    setError(""); setMsg("");
    try {
      await api.post("/api/attendance", { faculty_id: facultyId, date: attDate, status });
      setMsg(`Attendance updated for ${attDate}.`);
      loadAttendance();
      loadDirectory();
    } catch (err) {
      setError(errText(err));
    }
  }

  const deptNames = useMemo(
    () => Array.from(new Set(faculty.map((f) => f.department).filter(Boolean))).sort(),
    [faculty]
  );

  const filteredFaculty = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (deptFilter && f.department !== deptFilter) return false;
      if (availFilter && f.availability !== availFilter) return false;
      if (q && !`${f.name} ${f.email} ${f.designation || ""} ${f.specialization || ""}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [faculty, deptFilter, availFilter, search]);

  const attForSelectedDate = useMemo(() => {
    const map = {};
    attendance.filter((a) => a.date === attDate).forEach((a) => { map[a.faculty_id] = a; });
    return map;
  }, [attendance, attDate]);

  return (
    <div className="space-y-6">
      {/* Department Statistics Strip */}
      {departments.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {departments
            .filter((d) => d.department !== "Unassigned")
            .map((d) => (
              <button
                key={d.department}
                type="button"
                onClick={() => setDeptFilter(deptFilter === d.department ? "" : d.department)}
                className={`portal-card p-5 text-left transition-all hover:shadow-md ${
                  deptFilter === d.department ? "border-royal-600 ring-1 ring-royal-600/20" : ""
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center rounded-lg bg-navy-900 px-2.5 py-1 text-xs font-bold text-white">
                    {d.department}
                  </span>
                  {d.on_leave_today > 0 ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                      {d.on_leave_today} on leave today
                    </span>
                  ) : (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                      All available
                    </span>
                  )}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-lg font-bold text-navy-900 tabular-nums">{d.faculty_count}</p>
                    <p className="text-[11px] text-slate-500">Faculty</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-lg font-bold text-navy-900 tabular-nums">{d.subject_count}</p>
                    <p className="text-[11px] text-slate-500">Subjects</p>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <p className="text-lg font-bold text-teal-700 tabular-nums">{d.weekly_hours}</p>
                    <p className="text-[11px] text-slate-500">Hrs/wk</p>
                  </div>
                </div>
              </button>
            ))}
        </div>
      )}

      {/* Main Card */}
      <div className="portal-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSubtab("profiles")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  subtab === "profiles" ? "bg-white text-navy-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Faculty Profiles &amp; Workload
              </button>
              <button
                type="button"
                onClick={() => setSubtab("attendance")}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  subtab === "attendance" ? "bg-white text-navy-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Attendance Log
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin ? (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="portal-input w-auto py-1.5 text-xs font-medium"
              >
                <option value="">All departments</option>
                {deptNames.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            ) : (
              <span className="inline-flex items-center rounded-lg bg-navy-900/5 px-3 py-1.5 text-xs font-semibold text-navy-900">
                {user?.department ? `${user.department} Department` : "My Department"}
              </span>
            )}
            {subtab === "profiles" ? (
              <select
                value={availFilter}
                onChange={(e) => setAvailFilter(e.target.value)}
                className="portal-input w-auto py-1.5 text-xs font-medium"
              >
                <option value="">All availability</option>
                <option value="AVAILABLE">Available</option>
                <option value="ON_LEAVE">On Leave</option>
              </select>
            ) : (
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="portal-input w-auto py-1.5 text-xs tabular-nums"
              />
            )}
          </div>
        </div>

        {subtab === "profiles" && (
          <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3">
            <div className="relative max-w-sm">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                <IconSearch size={15} />
              </span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search faculty by name, specialization, or email..."
                className="portal-input py-1.5 pl-9 text-xs"
              />
            </div>
          </div>
        )}

        {(error || msg) && (
          <div className="space-y-2 px-5 pt-4">
            {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
            {msg && <Alert type="success" onDismiss={() => setMsg("")}>{msg}</Alert>}
          </div>
        )}

        {loading ? (
          <LoadingRows count={4} />
        ) : subtab === "profiles" ? (
          filteredFaculty.length === 0 ? (
            <EmptyState
              icon={<IconUsers size={24} />}
              title="No faculty found"
              description="Adjust your department, availability, or search filter."
            />
          ) : (
            <div className="grid gap-4 p-5 md:grid-cols-2">
              {filteredFaculty.map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl border border-slate-200/90 bg-white p-5 transition-all hover:border-slate-300 hover:shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={f.name} role="FACULTY" size="lg" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-display text-sm font-bold text-navy-900">{f.name}</h3>
                          {f.is_demo && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              Demo
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs font-medium text-slate-500">
                          {f.designation || "Faculty Member"}
                          {f.department ? ` · ${f.department}` : ""}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                        f.availability === "ON_LEAVE"
                          ? "bg-amber-50 text-amber-800 ring-amber-200"
                          : "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      }`}
                    >
                      {f.availability === "ON_LEAVE" ? <IconClock size={11} /> : <IconCheckCircle size={11} />}
                      {f.availability === "ON_LEAVE" ? "On Leave" : "Available"}
                    </span>
                  </div>

                  {/* Metadata */}
                  <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-600">
                    <p className="truncate"><span className="text-slate-400">Email:</span> {f.email}</p>
                    <p className="truncate"><span className="text-slate-400">Office:</span> {f.office_room || "—"}</p>
                    {f.qualification && (
                      <p className="col-span-2 truncate"><span className="text-slate-400">Qualification:</span> {f.qualification}</p>
                    )}
                    {f.specialization && (
                      <p className="col-span-2 truncate"><span className="text-slate-400">Specialization:</span> {f.specialization}</p>
                    )}
                    {f.phone && (
                      <p className="truncate"><span className="text-slate-400">Phone:</span> {f.phone}</p>
                    )}
                  </div>

                  {/* Workload & Attendance Bars */}
                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-royal-50 px-2.5 py-1 font-semibold text-royal-800 tabular-nums">
                      <IconBook size={13} />
                      {f.weekly_hours} hrs/week
                    </span>
                    {f.attendance_rate !== null && (
                      <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-800 tabular-nums">
                        {f.attendance_rate}% attendance ({f.attendance_days}d)
                      </span>
                    )}
                    {f.pending_leaves > 0 && (
                      <span className="rounded-lg bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 tabular-nums">
                        {f.pending_leaves} pending leave
                      </span>
                    )}
                  </div>

                  {/* Assigned subjects */}
                  {f.subjects.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {f.subjects.map((sub) => (
                        <span
                          key={sub}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                        >
                          {sub}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="overflow-x-auto">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Faculty</th>
                  <th>Department</th>
                  <th>Status ({attDate})</th>
                  <th className="text-right">Mark Attendance</th>
                </tr>
              </thead>
              <tbody>
                {faculty
                  .filter((f) => !deptFilter || f.department === deptFilter)
                  .map((f) => {
                    const rec = attForSelectedDate[f.id];
                    return (
                      <tr key={f.id} className="hover:bg-slate-50/70">
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={f.name} role="FACULTY" size="sm" />
                            <div>
                              <p className="font-semibold text-slate-800">{f.name}</p>
                              <p className="text-[11px] text-slate-400">{f.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="text-slate-600">{f.department || "—"}</td>
                        <td>
                          {rec ? (
                            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${ATT_BADGE[rec.status] || "bg-slate-100"}`}>
                              {rec.status.replace("_", " ")}
                              {rec.is_demo && <span className="opacity-60">(Demo)</span>}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">Not marked</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-right">
                          <div className="inline-flex gap-1.5">
                            {["PRESENT", "ON_LEAVE", "ABSENT"].map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => markStatus(f.id, st)}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                  rec?.status === st
                                    ? "border-navy-900 bg-navy-900 text-white"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                {st === "ON_LEAVE" ? "Leave" : st === "PRESENT" ? "Present" : "Absent"}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
