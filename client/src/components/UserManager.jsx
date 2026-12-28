import { useCallback, useEffect, useState } from "react";
import api from "../api";
import useDebounced from "../useDebounced";
import { errText, makePassword, passwordProblem } from "../format";

const ROLES = [["", "All roles"], ["HOD", "HOD"], ["FACULTY", "Faculty"], ["STUDENT", "Students"]];
const ROLE_CHIP = { HOD: "bg-indigo-100 text-indigo-800", FACULTY: "bg-teal-100 text-teal-800", STUDENT: "bg-amber-100 text-amber-800" };
const EMPTY = { name: "", email: "", role: "FACULTY", department: "", password: "" };

export default function UserManager() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const dSearch = useDebounced(search);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);          // new-user form, or null
  const [reset, setReset] = useState(null);        // { user, password }
  const [formError, setFormError] = useState("");
  const [issued, setIssued] = useState(null);      // { email, password, what } shown once, to hand over
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/users", { params: { ...(role ? { role } : {}), ...(dSearch ? { search: dSearch } : {}) } });
      setUsers(data);
      setError("");
    } catch (err) { setError(errText(err)); }
  }, [role, dSearch]);
  useEffect(() => { load(); }, [load]);

  const input = "w-full rounded border border-slate-300 px-3 py-2 text-sm";
  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function createUser(e) {
    e.preventDefault();
    setFormError("");
    if (form.name.trim().length < 2) return setFormError("Enter the person's name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setFormError("Enter a valid email address.");
    const problem = passwordProblem(form.password);
    if (problem) return setFormError(problem);
    setBusy(true);
    try {
      const { data } = await api.post("/api/users", { ...form, department: form.department || null });
      setIssued({ email: data.email, password: form.password, what: "Account created" });
      setForm(null);
      load();
    } catch (err) { setFormError(errText(err)); }
    finally { setBusy(false); }
  }

  async function resetPassword(e) {
    e.preventDefault();
    setFormError("");
    const problem = passwordProblem(reset.password);
    if (problem) return setFormError(problem);
    setBusy(true);
    try {
      await api.patch(`/api/users/${reset.user.id}/password`, { new_password: reset.password });
      setIssued({ email: reset.user.email, password: reset.password, what: "Password reset" });
      setReset(null);
    } catch (err) { setFormError(errText(err)); }
    finally { setBusy(false); }
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  }

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Users</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email"
            className="rounded border border-slate-300 px-3 py-1.5" />
          <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded border border-slate-300 px-2 py-1.5">
            {ROLES.map(([k, label]) => <option key={label} value={k}>{label}</option>)}
          </select>
          <button onClick={() => { setFormError(""); setIssued(null); setForm({ ...EMPTY, password: makePassword() }); }}
            className="rounded bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700">+ New user</button>
        </div>
      </div>

      {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

      {issued && (
        <div className="mb-3 rounded border border-green-200 bg-green-50 p-3 text-sm text-green-900">
          <p className="font-medium">{issued.what}. Give these login details to the user now; the password is not shown again.</p>
          <p className="mt-1">Email: <b>{issued.email}</b> &nbsp; Password: <b className="font-mono">{issued.password}</b></p>
          <div className="mt-2 flex gap-2">
            <button onClick={() => copy(`Email: ${issued.email}\nPassword: ${issued.password}`)} className="rounded bg-green-700 px-3 py-1 text-white">{copied ? "Copied" : "Copy"}</button>
            <button onClick={() => setIssued(null)} className="rounded border border-green-300 px-3 py-1">Done</button>
          </div>
          <p className="mt-2 text-xs text-green-800">Ask them to use Change password after logging in.</p>
        </div>
      )}

      {users.length === 0 ? (
        <p className="text-sm text-slate-500">No users match.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b text-slate-500"><tr><th className="py-2">Name</th><th>Email</th><th>Role</th><th>Department</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b last:border-0">
                  <td className="py-2 pr-2 font-medium">{u.name}</td>
                  <td className="pr-2">{u.email}</td>
                  <td className="pr-2"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ROLE_CHIP[u.role]}`}>{u.role}</span></td>
                  <td className="pr-2">{u.department || "-"}</td>
                  <td className="whitespace-nowrap text-right">
                    <button onClick={() => { setFormError(""); setIssued(null); setReset({ user: u, password: makePassword() }); }}
                      className="rounded bg-slate-100 px-3 py-1 hover:bg-slate-200">Reset password</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={createUser} className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-lg">
            <h3 className="mb-3 text-lg font-semibold">New user</h3>
            {formError && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
            <label className="mb-1 block text-sm font-medium">Full name</label>
            <input value={form.name} onChange={setF("name")} className={`${input} mb-3`} />
            <label className="mb-1 block text-sm font-medium">Email</label>
            <input type="email" value={form.email} onChange={setF("email")} className={`${input} mb-3`} placeholder="name@college.edu" />
            <div className="mb-3 grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">Role</label>
                <select value={form.role} onChange={setF("role")} className={input}>
                  <option value="FACULTY">Faculty</option><option value="STUDENT">Student</option><option value="HOD">HOD</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Department</label>
                <input value={form.department} onChange={setF("department")} className={input} placeholder="e.g. CSE" />
              </div>
            </div>
            <label className="mb-1 block text-sm font-medium">First password</label>
            <div className="mb-1 flex gap-2">
              <input value={form.password} onChange={setF("password")} className={`${input} font-mono`} />
              <button type="button" onClick={() => setForm({ ...form, password: makePassword() })} className="whitespace-nowrap rounded border border-slate-300 px-3 text-sm">Generate</button>
            </div>
            <p className="mb-4 text-xs text-slate-500">At least 8 characters, with a letter and a number. You will see it once after saving.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
              <button disabled={busy} className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60">{busy ? "Saving..." : "Create user"}</button>
            </div>
          </form>
        </div>
      )}

      {reset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={resetPassword} className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg">
            <h3 className="mb-1 text-lg font-semibold">Reset password</h3>
            <p className="mb-3 text-sm text-slate-600">{reset.user.name} ({reset.user.email})</p>
            {formError && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</div>}
            <label className="mb-1 block text-sm font-medium">New password</label>
            <div className="mb-4 flex gap-2">
              <input value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} className={`${input} font-mono`} />
              <button type="button" onClick={() => setReset({ ...reset, password: makePassword() })} className="whitespace-nowrap rounded border border-slate-300 px-3 text-sm">Generate</button>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReset(null)} className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
              <button disabled={busy} className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60">{busy ? "Saving..." : "Reset password"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
