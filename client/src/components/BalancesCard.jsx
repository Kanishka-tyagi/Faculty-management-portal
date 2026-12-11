import { useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../auth/AuthContext";

const plural = (n) => `${n} lecture${n === 1 ? "" : "s"}`;

export default function BalancesCard() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  useEffect(() => {
    api.get("/api/balances").then((r) => setRows(r.data)).catch(() => {});
  }, []);

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <h2 className="mb-3 font-semibold">Substitution balance</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">All square. Nobody owes anyone a lecture.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {rows.map((b) => (
            <li key={`${b.owed_by_id}-${b.owed_to_id}`} className="rounded border border-slate-200 p-2">
              {b.owed_by_id === user.id
                ? <>You owe <b>{b.owed_to_name}</b> {plural(b.count)}</>
                : <><b>{b.owed_by_name}</b> owes you {plural(b.count)}</>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
