import { useEffect, useState } from "react";
import api from "../api";

export default function DutiesCard() {
  const [duties, setDuties] = useState([]);
  useEffect(() => {
    api.get("/api/substitutions/my-duties").then((r) => setDuties(r.data)).catch(() => {});
  }, []);

  return (
    <div className="rounded-xl bg-white p-5 shadow">
      <h2 className="mb-3 font-semibold">My substitution duties</h2>
      {duties.length === 0 ? (
        <p className="text-sm text-slate-500">No upcoming duties.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {duties.map((d) => (
            <li key={d.id} className="rounded border border-slate-200 p-2">
              <span className="font-medium">{d.date}</span>, period {d.period}
              <div className="text-slate-600">{d.subject_name} ({d.class_name}), covering for {d.absent_faculty_name}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
