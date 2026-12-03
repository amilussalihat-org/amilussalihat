export async function apiFetch<T>(
  input: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const method = (init.method ?? "GET").toUpperCase();
  const isDynamicEndpoint =
    /^\/api\/(?:auth|member|admin|comments|donations\/lookup)(?:\/|\?|$)/.test(input);

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: init.cache ?? (method !== "GET" || isDynamicEndpoint ? "no-store" : "default"),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof (data as { error?: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}
