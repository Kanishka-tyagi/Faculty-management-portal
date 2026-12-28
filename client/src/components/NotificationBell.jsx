import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api";
import { fmt } from "../format";
import { IconBell, IconCalendar, IconMessage, IconSwap, IconCheck } from "./Icons";

function notifIcon(type = "") {
  if (type.startsWith("QUERY_")) return { icon: <IconMessage size={14} />, cls: "bg-royal-50 text-royal-700" };
  if (type.startsWith("SUBSTITUTION_")) return { icon: <IconSwap size={14} />, cls: "bg-teal-50 text-teal-700" };
  return { icon: <IconCalendar size={14} />, cls: "bg-amber-50 text-amber-700" };
}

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
    const t = setInterval(loadCount, 30000);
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
      <button
        type="button"
        onClick={toggle}
        aria-label="Notifications"
        className={`relative flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
          open
            ? "border-royal-300 bg-royal-50 text-royal-700"
            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        }`}
      >
        <IconBell size={18} />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white ring-2 ring-white tabular-nums">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xl animate-scale-in sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-navy-900">Notifications</span>
              {count > 0 && (
                <span className="rounded-full bg-royal-50 px-2 py-0.5 text-[11px] font-semibold text-royal-700 tabular-nums">
                  {count} new
                </span>
              )}
            </div>
            {count > 0 && (
              <button
                type="button"
                onClick={readAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-royal-700 hover:text-royal-800 hover:underline"
              >
                <IconCheck size={13} />
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                  <IconBell size={18} />
                </div>
                <p className="text-sm font-medium text-slate-600">You&apos;re all caught up</p>
                <p className="mt-0.5 text-xs text-slate-400">No notifications yet.</p>
              </div>
            ) : items.map((n) => {
              const ni = notifIcon(n.type);
              return (
                <button
                  type="button"
                  key={n.id}
                  onClick={() => click(n)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left text-sm transition-colors hover:bg-slate-50 ${
                    n.is_read ? "bg-white" : "bg-royal-50/45"
                  }`}
                >
                  <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${ni.cls}`}>
                    {ni.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className={`block leading-snug ${n.is_read ? "text-slate-600" : "font-medium text-slate-900"}`}>
                      {n.message}
                    </span>
                    <span className="mt-1 block text-[11px] text-slate-400">{fmt(n.created_at)}</span>
                  </div>
                  {!n.is_read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-royal-600" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
