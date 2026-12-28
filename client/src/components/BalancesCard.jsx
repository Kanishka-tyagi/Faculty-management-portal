import { useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";
import { Avatar, EmptyState } from "./UiPrimitives";
import { IconScale } from "./Icons";

const plural = (n) => `${n} lecture${n === 1 ? "" : "s"}`;

export default function BalancesCard() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/api/balances")
      .then((r) => setRows(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="portal-card flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <IconScale size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">Substitution balance</h2>
            <p className="text-xs text-slate-500">All-time lecture payback ledger</p>
          </div>
        </div>
        {rows.length > 0 && (
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 tabular-nums">
            {rows.length}
          </span>
        )}
      </div>

      {loading ? (
        <div className="p-5 text-sm text-slate-400">Loading balance...</div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<IconScale size={20} />}
          title="All balanced"
          description="Nobody owes anyone a lecture right now."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((b) => {
            const iOwe = b.owed_by_id === user.id;
            const otherName = iOwe ? b.owed_to_name : b.owed_by_name;
            return (
              <li
                key={`${b.owed_by_id}-${b.owed_to_id}`}
                className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm hover:bg-slate-50/70"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={otherName} role="FACULTY" size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800">{otherName}</p>
                    <p className="text-xs text-slate-500">
                      {iOwe ? "You owe payback" : "Owes you payback"}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${
                    iOwe
                      ? "bg-amber-50 text-amber-800 ring-amber-200/80"
                      : "bg-emerald-50 text-emerald-800 ring-emerald-200/80"
                  }`}
                >
                  {iOwe ? "−" : "+"}
                  {plural(b.count)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
