export class ApiError extends Error {
  constructor(status, { message, code, fields } = {}) {
    super(message || "Something went wrong. Try again.");
    this.status = status;
    this.code = code;
    this.fields = fields || {};
  }
}

let onSignedOut = () => {};
export const setSignedOutHandler = (handler) => {
  onSignedOut = handler;
};

async function request(method, path, { body, token } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { message: "You appear to be offline. Check your connection and try again.", code: "OFFLINE" });
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new ApiError(response.status, data?.error);
    if (error.code === "UNAUTHENTICATED") onSignedOut();
    throw error;
  }
  if (data === null) throw new ApiError(response.status);
  return data;
}

export const api = {
  get: (path, options) => request("GET", path, options),
  post: (path, body = {}, options) => request("POST", path, { body, ...options }),
  put: (path, body) => request("PUT", path, { body }),
  patch: (path, body) => request("PATCH", path, { body }),
  delete: (path) => request("DELETE", path),
};

export function toQuery(params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}
