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
