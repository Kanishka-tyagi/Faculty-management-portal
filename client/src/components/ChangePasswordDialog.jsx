import { useState } from "react";
import api from "../api";
import { errText, passwordProblem } from "../format";
import { Alert } from "./UiPrimitives";
import { IconClose, IconKey } from "./Icons";

export default function ChangePasswordDialog({ onClose }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-800 shadow-2xl animate-scale-in"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900/5 text-navy-900">
              <IconKey size={19} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-navy-900">Change password</h3>
              <p className="text-xs text-slate-500">Update your portal sign-in credentials</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <IconClose size={16} />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <Alert type="success">
              Your password has been updated successfully. Use your new password the next time you sign in.
            </Alert>
            <div className="flex justify-end">
              <button type="button" onClick={onClose} className="btn-primary">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {error && <Alert type="error">{error}</Alert>}

            <div>
              <label className="portal-label">Current password</label>
              <input
                type="password"
                value={f.current}
                onChange={set("current")}
                autoComplete="current-password"
                placeholder="Enter current password"
                className="portal-input"
              />
            </div>

            <div>
              <label className="portal-label">New password</label>
              <input
                type="password"
                value={f.next}
                onChange={set("next")}
                autoComplete="new-password"
                placeholder="Create a strong password"
                className="portal-input"
              />
              <p className="mt-1.5 text-xs text-slate-500">
                At least 8 characters, including one letter and one number.
              </p>
            </div>

            <div>
              <label className="portal-label">Confirm new password</label>
              <input
                type="password"
                value={f.again}
                onChange={set("again")}
                autoComplete="new-password"
                placeholder="Re-enter new password"
                className="portal-input"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? "Updating..." : "Update password"}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
