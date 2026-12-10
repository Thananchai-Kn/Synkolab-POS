const LOCAL_API_URL = (import.meta.env.VITE_LOCAL_API_URL as string | undefined) ?? 'http://127.0.0.1:5174/api';

export async function localApiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${LOCAL_API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error ?? `local_api_${response.status}`);
  return payload as T;
}
