// Pure resolver shared by the client and photo transport. Never log the key.
export function resolveSupabaseConfig(url: string | null | undefined, key: string | null | undefined) {
  try {
    const parsed = new URL(url ?? "");
    if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
        parsed.pathname !== "/" || parsed.search || parsed.hash || !key?.trim() ||
        key !== key.trim() || /\s/.test(key)) return null;
    return { url: parsed.origin, anonKey: key };
  } catch {
    return null;
  }
}
