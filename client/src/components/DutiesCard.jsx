import { useEffect, useState } from "react";
import api from "../api";
import { EmptyState } from "./UiPrimitives";
import { IconBook, IconCalendar, IconSwap } from "./Icons";

export default function DutiesCard() {
  const [duties, setDuties] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/api/substitutions/my-duties")
      .then((r) => setDuties(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="portal-card flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-royal-50 text-royal-700">
            <IconSwap size={18} />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-navy-900">My substitution duties</h2>
            <p className="text-xs text-slate-500">Confirmed upcoming lectures to cover</p>
          </div>
        </div>
        {duties.length > 0 && (
          <span className="rounded-full bg-royal-50 px-2.5 py-0.5 text-xs font-semibold text-royal-700 tabular-nums">
            {duties.length}
          </span>
        )}
      </div>

      {loading ? (
        <div className="p-5 text-sm text-slate-400">Loading duties...</div>
      ) : duties.length === 0 ? (
        <EmptyState
          icon={<IconCalendar size={20} />}
          title="No upcoming duties"
          description="You have no assigned substitution lectures right now."
        />
      ) : (
        <ul className="divide-y divide-slate-100">
          {duties.map((d) => (
            <li
              key={d.id}
              className="flex items-start justify-between gap-3 px-5 py-3.5 text-sm hover:bg-slate-50/70"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                  <IconBook size={15} />
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800">
                    {d.subject_name}{" "}
                    <span className="font-normal text-slate-500">({d.class_name})</span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Covering for <span className="font-medium text-slate-700">{d.absent_faculty_name}</span>
                  </p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-xs font-semibold text-navy-900 tabular-nums">{d.date}</p>
                <span className="mt-0.5 inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                  Period {d.period}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
