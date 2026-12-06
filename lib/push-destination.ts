const pendingKey = "carvisio.push-destination.v1";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function safePushDestination(href: string) {
  try {
    const url = new URL(href, location.origin);
    if (url.origin !== location.origin || url.pathname !== "/car/") return null;
    const id = url.searchParams.get("id");
    const family = url.searchParams.get("family");
    const vehicle = id ?? family ?? "";
    if (!!id === !!family || !uuid.test(vehicle)) return null;
    const action = url.searchParams.get("action");
    const target = url.searchParams.get("target");
    if (action !== "attention" && action !== "mileage" && action !== "component" && action !== "plan") return null;
    if ((action === "component" || action === "plan") && !uuid.test(target ?? "")) return null;
    const params = new URLSearchParams({ [id ? "id" : "family"]: vehicle, action });
    if (target && (action === "component" || action === "plan")) params.set("target", target);
    return `/car/?${params}`;
  } catch { return null; }
}

export function rememberPushDestination(href: string) {
  const destination = safePushDestination(href);
  if (!destination) return false;
  try {
    sessionStorage.setItem(pendingKey, destination);
    return true;
  } catch {
    return false;
  }
}

export function pendingPushDestination() {
  try {
    const href = sessionStorage.getItem(pendingKey);
    return href ? safePushDestination(href) : null;
  } catch {
    return null;
  }
}

export function clearPushDestination() {
  try { sessionStorage.removeItem(pendingKey); } catch {}
}
