import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import NotificationBell from "./NotificationBell";

export default function Layout({ title, onNotificationClick, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-indigo-700 text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <h1 className="text-lg font-semibold">{title}</h1>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline">{user?.name} ({user?.role})</span>
            <NotificationBell onItemClick={onNotificationClick} />
            <button
              onClick={() => { logout(); navigate("/login"); }}
              className="rounded bg-white/20 px-3 py-1 hover:bg-white/30"
            >
              Logout
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl p-4">{children}</main>
    </div>
  );
}
