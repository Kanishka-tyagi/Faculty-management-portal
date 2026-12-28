import { useState } from "react";
import api from "../api";
import { errText, passwordProblem } from "../format";

export default function ChangePasswordDialog({ onClose }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const input = "w-full rounded border border-slate-300 px-3 py-2 text-sm";

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (!f.current) return setError("Enter your current password.");
    const problem = passwordProblem(f.next);
    if (problem) return setError(problem);
    if (f.next !== f.again) return setError("The new passwords do not match.");
    if (f.next === f.current) return setError("The new password must be different from the current one.");
    setBusy(true);
    try {
      await api.post("/api/auth/change-password", { current_password: f.current, new_password: f.next });
      setDone(true);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl bg-white p-5 text-slate-800 shadow-lg">
        <h3 className="mb-3 text-lg font-semibold">Change password</h3>
        {done ? (
          <>
            <div className="mb-4 rounded bg-green-50 px-3 py-2 text-sm text-green-700">Your password was changed. Use it the next time you log in.</div>
            <div className="flex justify-end"><button type="button" onClick={onClose} className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white">Close</button></div>
          </>
        ) : (
          <>
            {error && <div className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <label className="mb-1 block text-sm font-medium">Current password</label>
            <input type="password" value={f.current} onChange={set("current")} autoComplete="current-password" className={`${input} mb-3`} />
            <label className="mb-1 block text-sm font-medium">New password</label>
            <input type="password" value={f.next} onChange={set("next")} autoComplete="new-password" className={`${input} mb-1`} />
            <p className="mb-3 text-xs text-slate-500">At least 8 characters, with a letter and a number.</p>
            <label className="mb-1 block text-sm font-medium">Repeat new password</label>
            <input type="password" value={f.again} onChange={set("again")} autoComplete="new-password" className={`${input} mb-4`} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded border border-slate-300 px-4 py-1.5 text-sm">Cancel</button>
              <button disabled={busy} className="rounded bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
                {busy ? "Saving..." : "Change password"}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
