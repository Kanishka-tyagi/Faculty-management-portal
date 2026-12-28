import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import useDebounced from "../useDebounced";
import { errText, makePassword, passwordProblem } from "../format";
import { Alert, Avatar, EmptyState, LoadingRows } from "./UiPrimitives";
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconKey,
  IconRefresh,
  IconSearch,
  IconUserPlus,
  IconUsers,
} from "./Icons";

const ROLES = [
  ["", "All roles"],
  ["HOD", "HOD"],
  ["FACULTY", "Faculty"],
  ["STUDENT", "Students"],
];

const ROLE_CHIP = {
  SUPER_ADMIN: "bg-royal-700 text-white ring-royal-700",
  HOD: "bg-navy-900/10 text-navy-900 ring-navy-900/15",
  FACULTY: "bg-teal-50 text-teal-800 ring-teal-200",
  STUDENT: "bg-royal-50 text-royal-800 ring-royal-200",
};

const EMPTY = { name: "", email: "", role: "FACULTY", department: "", password: "" };

export default function UserManager({ onChanged }) {
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === "SUPER_ADMIN";
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const dSearch = useDebounced(search);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [reset, setReset] = useState(null);
  const [formError, setFormError] = useState("");
  const [issued, setIssued] = useState(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/api/users", {
        params: { ...(role ? { role } : {}), ...(dSearch ? { search: dSearch } : {}) },
      });
      setUsers(data);
      setError("");
    } catch (err) {
      setError(errText(err));
    } finally {
      setLoading(false);
    }
  }, [role, dSearch]);

  useEffect(() => {
    const t = setTimeout(() => { load(); }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const setF = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function createUser(e) {
    e.preventDefault();
    setFormError("");
    if (form.name.trim().length < 2) return setFormError("Enter the person's name.");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()))
      return setFormError("Enter a valid email address.");
    const problem = passwordProblem(form.password);
    if (problem) return setFormError(problem);
    setBusy(true);
    try {
      const { data } = await api.post("/api/users", { ...form, department: form.department || null });
      setIssued({ email: data.email, password: form.password, what: "Account created" });
      setForm(null);
      load();
      onChanged?.();
    } catch (err) {
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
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
    } catch (err) {
      setFormError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  }

  return (
    <div className="portal-card overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900/5 text-navy-900">
            <IconUsers size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">Directory &amp; Accounts</h2>
            <p className="text-xs text-slate-500">
              {users.length} account{users.length === 1 ? "" : "s"} shown
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError("");
            setIssued(null);
            setForm({
              ...EMPTY,
              department: isSuperAdmin ? "" : currentUser?.department || "",
              password: makePassword(),
            });
          }}
          className="btn-primary py-1.5 text-xs"
        >
          <IconUserPlus size={15} />
          New user
        </button>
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
            placeholder="Search by name or email..."
            className="portal-input py-1.5 pl-9 text-xs"
          />
        </div>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="portal-input w-auto py-1.5 text-xs font-medium"
        >
          {ROLES.map(([k, label]) => (
            <option key={label} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Error & One-time Issued Credentials */}
      {(error || issued) && (
        <div className="space-y-3 px-5 pt-4">
          {error && <Alert type="error" onDismiss={() => setError("")}>{error}</Alert>}
          {issued && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-950">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-emerald-900">
                    {issued.what}. Share these login details now — the password is not shown again.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-3 text-xs">
                    <span className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-emerald-200">
                      Email: <strong className="font-semibold">{issued.email}</strong>
                    </span>
                    <span className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-emerald-200">
                      Password: <strong className="font-mono font-semibold">{issued.password}</strong>
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-emerald-800">
                    Ask the user to change their password after first login.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => copy(`Email: ${issued.email}\nPassword: ${issued.password}`)}
                    className="btn-success px-3 py-1.5 text-xs"
                  >
                    {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssued(null)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Users Table */}
      {loading ? (
        <LoadingRows count={5} />
      ) : users.length === 0 ? (
        <EmptyState
          icon={<IconUsers size={24} />}
          title="No matching users"
          description="Try clearing your search or selecting a different role filter."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="portal-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
                <th>Department</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={u.name} role={u.role} size="sm" />
                      <span className="font-semibold text-slate-800 whitespace-nowrap">{u.name}</span>
                    </div>
                  </td>
                  <td className="text-slate-600 whitespace-nowrap">{u.email}</td>
                  <td>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset ${
                        ROLE_CHIP[u.role] || "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="text-slate-600">{u.department || <span className="text-slate-300">—</span>}</td>
                  <td className="whitespace-nowrap text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setFormError("");
                        setIssued(null);
                        setReset({ user: u, password: makePassword() });
                      }}
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      <IconKey size={13} />
                      Reset password
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* New User Modal */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
          <form
            onSubmit={createUser}
            role="dialog"
            aria-modal="true"
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
                  <IconUserPlus size={19} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900">Create new user</h3>
                  <p className="text-xs text-slate-500">Provision an institutional portal account</p>
                </div>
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
                <label className="portal-label">Full name</label>
                <input
                  value={form.name}
                  onChange={setF("name")}
                  placeholder="e.g. Dr. Priya Verma"
                  className="portal-input"
                />
              </div>

              <div>
                <label className="portal-label">Email address</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={setF("email")}
                  placeholder="name@college.edu"
                  className="portal-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="portal-label">Role</label>
                  <select value={form.role} onChange={setF("role")} className="portal-input">
                    <option value="FACULTY">Faculty</option>
                    <option value="STUDENT">Student</option>
                    <option value="HOD">HOD</option>
                    {isSuperAdmin && <option value="SUPER_ADMIN">Super Admin</option>}
                  </select>
                </div>
                <div>
                  <label className="portal-label">Department</label>
                  <input
                    value={form.department}
                    onChange={setF("department")}
                    disabled={!isSuperAdmin}
                    placeholder="e.g. CSE"
                    className="portal-input"
                  />
                </div>
              </div>

              <div>
                <label className="portal-label">Initial password</label>
                <div className="flex gap-2">
                  <input
                    value={form.password}
                    onChange={setF("password")}
                    className="portal-input font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, password: makePassword() })}
                    className="btn-secondary shrink-0 px-3 text-xs"
                  >
                    <IconRefresh size={13} />
                    Generate
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Minimum 8 characters with a letter and a number. Shown once after creation.
                </p>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button type="button" onClick={() => setForm(null)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? "Creating..." : "Create user"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Reset Password Modal */}
      {reset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
          <form
            onSubmit={resetPassword}
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <IconKey size={19} />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900">Reset password</h3>
                  <p className="text-xs text-slate-500">
                    {reset.user.name} ({reset.user.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReset(null)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <IconClose size={16} />
              </button>
            </div>

            {formError && <div className="mb-4"><Alert type="error">{formError}</Alert></div>}

            <div>
              <label className="portal-label">Temporary new password</label>
              <div className="flex gap-2">
                <input
                  value={reset.password}
                  onChange={(e) => setReset({ ...reset, password: e.target.value })}
                  className="portal-input font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setReset({ ...reset, password: makePassword() })}
                  className="btn-secondary shrink-0 px-3 text-xs"
                >
                  <IconRefresh size={13} />
                  Generate
                </button>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <button type="button" onClick={() => setReset(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? "Resetting..." : "Reset password"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
