// Remembers the complaint a customer looked up, for this browser tab only.
const KEY = "sentra-track";

export function rememberTracking(token) {
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked. The customer then looks the complaint up again.
  }
}

export function savedTracking() {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
