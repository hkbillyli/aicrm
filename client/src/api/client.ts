export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  let body = options.body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }

  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...options,
    headers,
    body,
  });

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data?.error?.message || res.statusText || "Request failed";
    throw new ApiError(res.status, message, data?.error?.code);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "POST", body: body as any }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: "PUT", body: body as any }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};