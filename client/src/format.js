// The API sends UTC times without a trailing "Z"; add it so the browser shows local time.
export function fmt(iso) {
  if (!iso) return "";
  const s = /(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`;
  return new Date(s).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function errText(err) {
  const d = err.response?.data?.detail;
  if (!err.response) return "Cannot reach the server.";
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => `${x.loc?.slice(-1)[0]}: ${x.msg.replace("Value error, ", "")}`).join(". ");
  return "Something went wrong.";
}

// Download rows as a CSV file that opens correctly in Excel.
export function downloadCsv(filename, columns, rows) {
  const esc = (v) => {
    const t = String(v ?? "");
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [columns.map((c) => esc(c.label)).join(","), ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(","))];
  const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

// Random password with at least one letter and one number (no look-alike characters).
export function makePassword(length = 10) {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const digits = "23456789";
  const pick = (set) => set[crypto.getRandomValues(new Uint32Array(1))[0] % set.length];
  const chars = [pick(letters), pick(digits)];
  while (chars.length < length) chars.push(pick(letters + digits));
  return chars.sort(() => crypto.getRandomValues(new Uint32Array(1))[0] % 2 - 0.5).join("");
}

// Same rule as the server: 8 or more characters with a letter and a number.
export function passwordProblem(pw) {
  if (pw.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Include at least one letter and one number.";
  return "";
}
