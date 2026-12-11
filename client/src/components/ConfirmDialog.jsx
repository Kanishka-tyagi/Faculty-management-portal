// Confirmation prompt for consequential actions (approve / reject).
export default function ConfirmDialog({
  open, title, message, confirmLabel = "Confirm", danger = false,
  withNote = false, note = "", onNote, onConfirm, onCancel, busy = false,
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg">
        <h3 className="mb-1 text-lg font-semibold">{title}</h3>
        <p className="mb-3 text-sm text-slate-600">{message}</p>
        {withNote && (
          <textarea
            rows={2} maxLength={300} value={note} onChange={(e) => onNote(e.target.value)}
            placeholder="Note for the faculty (optional)"
            className="mb-3 w-full rounded border border-slate-300 px-3 py-2 text-sm"
          />
        )}
        <div className="flex justify-end gap-2">
          <button onClick={onCancel} disabled={busy}
            className="rounded border border-slate-300 px-4 py-1.5 text-sm hover:bg-slate-50">
            Cancel
          </button>
          <button onClick={onConfirm} disabled={busy}
            className={`rounded px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60 ${
              danger ? "bg-red-600 hover:bg-red-700" : "bg-green-600 hover:bg-green-700"}`}>
            {busy ? "Saving..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
