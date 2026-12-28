import { useMemo } from "react";

// Clean, zero-dependency SVG Donut chart for status/role distributions.
export function DonutChart({ data, centerLabel, centerValue, size = 152, thickness = 18 }) {
  const total = useMemo(() => data.reduce((sum, d) => sum + (d.value || 0), 0), [data]);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (total === 0) return [];
    let offset = 0;
    return data
      .filter((d) => d.value > 0)
      .map((d) => {
        const fraction = d.value / total;
        const dash = fraction * circumference;
        const seg = { ...d, dash, gap: circumference - dash, offset };
        offset += dash;
        return seg;
      });
  }, [data, total, circumference]);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EEF2F6"
            strokeWidth={thickness}
          />
          {segments.map((seg) => (
            <circle
              key={seg.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={thickness}
              strokeDasharray={`${seg.dash} ${seg.gap}`}
              strokeDashoffset={-seg.offset}
              strokeLinecap="butt"
              className="transition-all duration-500 ease-out"
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {centerValue ?? total}
          </span>
          {centerLabel && (
            <span className="text-[11px] font-medium text-slate-500">{centerLabel}</span>
          )}
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2 text-sm">
        {data.map((d) => {
          const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
          return (
            <li key={d.label} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-slate-600">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: d.color }}
                />
                <span className="truncate capitalize">{d.label}</span>
              </span>
              <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                <span className="font-semibold text-slate-800">{d.value}</span>
                <span className="w-8 text-right text-[11px] text-slate-400">{pct}%</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Horizontal proportional bar list for categories / status breakdowns.
export function HorizontalBarList({ items, barColor = "#2563EB", emptyText = "No data yet." }) {
  const max = useMemo(() => Math.max(1, ...items.map((i) => i.value || 0)), [items]);
  const total = useMemo(() => items.reduce((s, i) => s + (i.value || 0), 0), [items]);

  if (items.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const pct = total > 0 ? (item.value / max) * 100 : 0;
        const share = total > 0 ? Math.round((item.value / total) * 100) : 0;
        return (
          <div key={item.label}>
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-700 capitalize">{item.label}</span>
              <span className="shrink-0 tabular-nums text-slate-500">
                <strong className="font-semibold text-slate-800">{item.value}</strong>
                {total > 0 && <span className="ml-1 text-slate-400">({share}%)</span>}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full transition-all duration-500 ease-out"
                style={{ width: `${item.value > 0 ? Math.max(pct, 4) : 0}%`, backgroundColor: item.color || barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Grouped vertical bar chart comparing two metrics per faculty member (e.g. Missed vs Covered).
export function GroupedBarChart({ data, seriesA, seriesB }) {
  const maxVal = useMemo(() => {
    const vals = data.flatMap((d) => [d[seriesA.key] || 0, d[seriesB.key] || 0]);
    return Math.max(1, ...vals);
  }, [data, seriesA.key, seriesB.key]);

  if (!data.length) {
    return <p className="py-8 text-center text-sm text-slate-500">No faculty workload data for this period.</p>;
  }

  const ticks = [maxVal, Math.ceil(maxVal / 2), 0];
  const uniqueTicks = [...new Set(ticks)];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-4 text-xs">
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: seriesA.color }} />
          {seriesA.label}
        </span>
        <span className="flex items-center gap-1.5 text-slate-600">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: seriesB.color }} />
          {seriesB.label}
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="relative flex min-w-[320px] gap-2 pt-2">
          {/* Y-axis ticks */}
          <div className="flex h-44 w-7 shrink-0 flex-col justify-between pb-6 text-right text-[11px] tabular-nums text-slate-400">
            {uniqueTicks.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>

          {/* Plot area */}
          <div className="relative flex flex-1 items-end justify-around gap-3 border-b border-l border-slate-200 px-3 pb-0 h-[152px]">
            {/* Horizontal grid lines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-slate-100" />
            <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-slate-100" />

            {data.map((item) => {
              const aVal = item[seriesA.key] || 0;
              const bVal = item[seriesB.key] || 0;
              const aH = maxVal > 0 ? Math.round((aVal / maxVal) * 136) : 0;
              const bH = maxVal > 0 ? Math.round((bVal / maxVal) * 136) : 0;
              return (
                <div key={item.name} className="group flex flex-1 flex-col items-center justify-end h-full min-w-[48px] max-w-[96px]">
                  <div className="flex w-full items-end justify-center gap-1.5">
                    <div className="relative flex flex-col items-center">
                      {aVal > 0 && (
                        <span className="mb-0.5 text-[10px] font-medium text-slate-500 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                          {aVal}
                        </span>
                      )}
                      <div
                        className="w-4 rounded-t-md transition-all duration-500 ease-out sm:w-5"
                        style={{
                          height: `${aVal > 0 ? Math.max(aH, 4) : 2}px`,
                          backgroundColor: aVal > 0 ? seriesA.color : "#E2E8F0",
                        }}
                        title={`${item.name} — ${seriesA.label}: ${aVal}`}
                      />
                    </div>
                    <div className="relative flex flex-col items-center">
                      {bVal > 0 && (
                        <span className="mb-0.5 text-[10px] font-medium text-slate-500 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                          {bVal}
                        </span>
                      )}
                      <div
                        className="w-4 rounded-t-md transition-all duration-500 ease-out sm:w-5"
                        style={{
                          height: `${bVal > 0 ? Math.max(bH, 4) : 2}px`,
                          backgroundColor: bVal > 0 ? seriesB.color : "#E2E8F0",
                        }}
                        title={`${item.name} — ${seriesB.label}: ${bVal}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* X-axis labels */}
        <div className="ml-9 flex min-w-[284px] justify-around gap-3 px-3 pt-2">
          {data.map((item) => (
            <div
              key={item.name}
              className="flex-1 min-w-[48px] max-w-[96px] truncate text-center text-[11px] font-medium text-slate-600"
              title={item.name}
            >
              {item.name}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
