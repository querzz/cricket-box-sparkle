/**
 * Attach Telegram Mini App initData to authenticated admin GET requests.
 * Mutating requests continue to use their existing JSON-body authentication.
 */
export function adminApiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const options = init ?? {};
  const method = (options.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return fetch(input, options);
  if (typeof window === "undefined") return fetch(input, options);

  const initData = (window as Window & { Telegram?: { WebApp?: { initData?: string } } })
    .Telegram?.WebApp?.initData?.trim() ?? "";
  if (!initData) return fetch(input, options);

  const headers = new Headers(options.headers);
  headers.set("x-telegram-init-data", initData);
  return fetch(input, { ...options, headers });
}
