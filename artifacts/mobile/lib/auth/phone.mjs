// Test helper: the installed Supabase library on a made-up phone, with a made-up auth server.
import { Buffer } from "node:buffer";
import { createClient } from "@supabase/supabase-js";

const URL_ = "https://project.test";
export const KEY = "sb-project-auth-token";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const jwt = (user, n) => [{ alg: "HS256", typ: "JWT" }, { sub: user, n, exp: 4e9 }, "sig"].map((p) => Buffer.from(JSON.stringify(p)).toString("base64url")).join(".");
const json = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Sessions the server knows, by refresh token. */
export function authServer() {
  const s = { online: true, slow: null, live: new Map(), calls: [], n: 0, deleted: new Set(), status: null };
  s.issue = (user, expiresIn = 3600) => {
    s.n += 1;
    const session = { access_token: jwt(user, s.n), refresh_token: `r${s.n}`, token_type: "bearer", expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn, user: { id: user, aud: "authenticated" } };
    s.live.set(session.refresh_token, { user, access: session.access_token });
    return session;
  };
  s.sessionsOf = (user) => [...s.live.values()].filter((x) => x.user === user).length;
  s.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const what = url.pathname.endsWith("/logout") ? "logout" : url.searchParams.get("grant_type") ?? url.pathname;
    s.calls.push(what);
    if (s.slow) await Promise.race([s.slow, new Promise((_, no) => init.signal?.addEventListener("abort", () => no(new Error("aborted"))))]);
    if (!s.online) throw new TypeError("Network request failed");
    if (s.status) return json(s.status, { message: "down" });
    if (what === "logout") {
      const token = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "");
      const user = token && JSON.parse(Buffer.from(token.split(".")[1], "base64url")).sub;
      if (s.deleted.has(user)) return json(403, { code: "user_not_found", message: "gone" });
      for (const [key, value] of s.live) if (value.user === user) s.live.delete(key);
      return json(204, null);
    }
    if (what === "refresh_token") {
      const known = s.live.get(JSON.parse(init.body).refresh_token);
      if (!known || s.deleted.has(known.user)) return json(400, { code: "refresh_token_not_found", message: "gone" });
      s.live.delete(JSON.parse(init.body).refresh_token);
      return json(200, s.issue(known.user));
    }
    if (what === "id_token") return json(200, s.issue(JSON.parse(init.body).id_token));
    return json(404, {});
  };
  return s;
}

/** Starts the app: the same options as lib/supabase.ts. `disk` survives a restart. */
export function startApp(disk, fetch) {
  const events = [];
  const client = createClient(URL_, "anon", {
    auth: {
      storage: { getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => void disk.set(k, v), removeItem: async (k) => void disk.delete(k) },
      autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, flowType: "pkce",
    },
    global: { fetch },
  });
  client.auth.stopAutoRefresh();
  client.auth.onAuthStateChange((event, session) => { events.push([event, session?.user.id ?? null]); });
  return { client, auth: client.auth, events, user: async () => (await client.auth.getSession()).data.session?.user.id ?? null };
}
