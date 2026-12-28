import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";
import { fmt } from "../format";

export default function NotificationBell({ onItemClick }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const box = useRef(null);

  const loadCount = useCallback(() => {
    api.get("/api/notifications/unread-count").then((r) => setCount(r.data.count)).catch(() => {});
  }, []);

  useEffect(() => {
    loadCount();
    const t = setInterval(loadCount, 30000);          // light polling, no websockets needed
    return () => clearInterval(t);
  }, [loadCount]);

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        const { data } = await api.get("/api/notifications", { params: { limit: 20 } });
        setItems(data);
        loadCount();
      } catch { /* ignore */ }
    }
  }

  async function click(n) {
    if (!n.is_read) {
      try {
        await api.patch(`/api/notifications/${n.id}/read`);
        setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
        setCount((c) => Math.max(0, c - 1));
      } catch { /* ignore */ }
    }
    setOpen(false);
    onItemClick?.(n);
  }

  async function readAll() {
    await api.post("/api/notifications/read-all");
    setItems((xs) => xs.map((x) => ({ ...x, is_read: true })));
    setCount(0);
  }

  return (
    <div className="relative" ref={box}>
      <button onClick={toggle} aria-label="Notifications"
        className="relative rounded bg-white/20 p-1.5 hover:bg-white/30">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-red-500 px-1 text-center text-[11px] font-semibold leading-[18px] text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-xl bg-white text-slate-800 shadow-xl ring-1 ring-black/5">
          <div className="flex items-center justify-between border-b px-4 py-2">
            <span className="font-semibold">Notifications</span>
            {count > 0 && <button onClick={readAll} className="text-xs text-indigo-600 hover:underline">Mark all read</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No notifications yet.</p>
            ) : items.map((n) => (
              <button key={n.id} onClick={() => click(n)}
                className={`block w-full border-b px-4 py-2 text-left text-sm last:border-0 hover:bg-slate-50 ${n.is_read ? "" : "bg-indigo-50"}`}>
                <span className={n.is_read ? "text-slate-600" : "font-medium"}>{n.message}</span>
                <span className="mt-0.5 block text-xs text-slate-400">{fmt(n.created_at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
