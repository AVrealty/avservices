export function secureDatabaseUrl(raw: string) {
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    // Pin certificate and hostname verification across driver versions.
    url.searchParams.delete("ssl");
    url.searchParams.delete("uselibpqcompat");
    url.searchParams.set("sslmode", "verify-full");
  }
  return url.href;
}
