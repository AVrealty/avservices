export function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_URL?.trim() || "/api/v1").replace(/\/+$/, "");
  return `${base}/${path.replace(/^\/+/, "")}`;
}
