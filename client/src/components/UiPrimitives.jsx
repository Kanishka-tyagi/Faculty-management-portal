// Reusable UI primitives for consistent institutional SaaS styling across all pages.

export function Alert({ type = "error", children, onDismiss }) {
  if (!children) return null;
  const styles = {
    error: "border-rose-200 bg-rose-50 text-rose-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    info: "border-royal-200 bg-royal-50 text-royal-800",
  };
  return (
    <div
      role={type === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${styles[type] || styles.info}`}
    >
      <div className="flex items-start gap-2.5">
        <AlertIcon type={type} />
        <div className="leading-relaxed">{children}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="shrink-0 rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}

function AlertIcon({ type }) {
  if (type === "success") {
    return (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (type === "warning") {
    return (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4M12 17h.01" />
      </svg>
    );
  }
  if (type === "info") {
    return (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-royal-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
    );
  }
  return (
    <svg className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="m15 9-6 6M9 9l6 6" />
    </svg>
  );
}

export function StatCard({ label, value, hint, icon, tone = "navy", onClick }) {
  const tones = {
    navy: { box: "bg-navy-900/5 text-navy-900", ring: "hover:border-navy-700/30" },
    royal: { box: "bg-royal-50 text-royal-700", ring: "hover:border-royal-300" },
    teal: { box: "bg-teal-50 text-teal-700", ring: "hover:border-teal-300" },
    amber: { box: "bg-amber-50 text-amber-700", ring: "hover:border-amber-300" },
    emerald: { box: "bg-emerald-50 text-emerald-700", ring: "hover:border-emerald-300" },
    rose: { box: "bg-rose-50 text-rose-700", ring: "hover:border-rose-300" },
    slate: { box: "bg-slate-100 text-slate-600", ring: "hover:border-slate-300" },
  };
  const t = tones[tone] || tones.navy;
  const Comp = onClick ? "button" : "div";

  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={`portal-card group flex w-full items-start justify-between gap-3 p-5 text-left transition-all ${
        onClick ? `cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${t.ring}` : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-[28px]">
          {value}
        </p>
        {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
      </div>
      {icon && (
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform ${onClick ? "group-hover:scale-105" : ""} ${t.box}`}>
          {icon}
        </div>
      )}
    </Comp>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      {description && <p className="mt-1 max-w-xs text-xs text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Avatar({ name, role, size = "md" }) {
  const initials = (name || "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
  const sizes = {
    sm: "h-7 w-7 text-[11px]",
    md: "h-9 w-9 text-xs",
    lg: "h-11 w-11 text-sm",
  };
  const colors = {
    HOD: "bg-navy-800 text-white",
    FACULTY: "bg-teal-600 text-white",
    STUDENT: "bg-royal-600 text-white",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${sizes[size] || sizes.md} ${colors[role] || "bg-slate-200 text-slate-700"}`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function LoadingRows({ count = 4 }) {
  return (
    <div className="space-y-3 p-5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 animate-pulse">
          <div className="h-4 w-1/4 rounded bg-slate-200/80" />
          <div className="h-4 w-1/3 rounded bg-slate-100" />
          <div className="ml-auto h-5 w-16 rounded-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

export function BrandLogo({ dark = false, compact = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-sm ${
          dark ? "bg-royal-600 text-white" : "bg-navy-900 text-white"
        }`}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className={`truncate font-display text-sm font-bold tracking-tight ${dark ? "text-white" : "text-navy-900"}`}>
            FacultyPortal
          </div>
          <div className={`truncate text-[10px] font-medium uppercase tracking-wider ${dark ? "text-slate-400" : "text-slate-500"}`}>
            Academic Admin
          </div>
        </div>
      )}
    </div>
  );
}
