import { IconAlertTriangle, IconCheckCircle, IconClose } from "./Icons";

// Confirmation prompt for consequential actions (approve / reject / cancel).
export default function ConfirmDialog({
  open, title, message, confirmLabel = "Confirm", danger = false,
  withNote = false, note = "", onNote, onConfirm, onCancel, busy = false,
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px] animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl animate-scale-in"
      >
        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              danger ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
            }`}
          >
            {danger ? <IconAlertTriangle size={20} /> : <IconCheckCircle size={20} />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold text-navy-900">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{message}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <IconClose size={16} />
          </button>
        </div>

        {withNote && (
          <div className="mt-4">
            <label className="portal-label">Decision note (optional)</label>
            <textarea
              rows={3}
              maxLength={300}
              value={note}
              onChange={(e) => onNote(e.target.value)}
              placeholder="Add a note for the faculty member..."
              className="portal-input resize-none"
            />
            <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">{note.length}/300</p>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" onClick={onCancel} disabled={busy} className="btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={danger ? "btn-danger" : "btn-success"}
          >
            {busy ? "Saving..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
