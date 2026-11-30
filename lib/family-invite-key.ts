export const FAMILY_INVITE_KEY = "carvisio.family.invite";

// Stash the bearer token before third-party scripts can read the URL.
export const FAMILY_INVITE_BOOT_SCRIPT = `(() => {
  if (!/^\\/family\\/?$/.test(location.pathname)) return;
  const token = location.hash.slice(1);
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return;
  try {
    sessionStorage.setItem("${FAMILY_INVITE_KEY}", token);
    history.replaceState(history.state, "", location.pathname + location.search);
  } catch {}
})();`;
