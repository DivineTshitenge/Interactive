/**
 * Banc d'essai local : exécute les vraies migrations SQL dans PostgreSQL (PGlite)
 * et sert un sous-ensemble de l'API HTTP de Supabase au vrai client supabase-js.
 * L'authentification est simulée ; elle ne remplace pas un essai sur un projet Supabase.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

const BOOTSTRAP = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- Anciens droits par défaut, pour vérifier que les migrations les retirent.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', is_anonymous boolean not null default false);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
`;

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(BOOTSTRAP);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  return db;
}

/** Exécute une requête avec le rôle et l'identité qu'aurait un appel à la Data API. */
export function asUser<T>(db: PGlite, userId: string | null, task: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const role = userId ? "authenticated" : "anon";
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(userId ? { sub: userId, role } : { role })]);
    await tx.exec(`set local role ${role}`);
    return task(tx);
  });
}

interface FakeUser {
  id: string;
  email: string;
  password: string | null;
  is_anonymous: boolean;
  new_email?: string;
  user_metadata: Record<string, unknown>;
  created_at: string;
  last_sign_in_at: string;
  confirmed: boolean;
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const authError = (status: number, code: string, msg = code) => json({ code, error_code: code, msg }, status);

export async function createFakeSupabase(options: { confirmEmail?: boolean } = {}) {
  const db = await createDatabase();
  const users = new Map<string, FakeUser>();
  const sessions = new Map<string, { userId: string; refresh: string }>();
  const outbox: { email: string; type: string; userId: string; redirectTo: string | null }[] = [];
  const control = { offline: false, dropNextResponse: false, confirmEmail: options.confirmEmail ?? false };

  const publicUser = (u: FakeUser) => {
    const rest: Partial<FakeUser> = { ...u };
    delete rest.password;
    delete rest.confirmed;
    return { ...rest, aud: "authenticated", role: "authenticated", app_metadata: {}, identities: [] };
  };
  const issue = (u: FakeUser, sid: string = randomUUID()) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const refresh = randomUUID();
    sessions.set(sid, { userId: u.id, refresh });
    const claims = { sub: u.id, role: "authenticated", aud: "authenticated", exp, session_id: sid, is_anonymous: u.is_anonymous };
    return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.sig`, refresh_token: refresh, token_type: "bearer", expires_in: 3600, expires_at: exp, user: publicUser(u) };
  };
  const caller = (headers: Headers) => {
    const token = headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
    try {
      const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
      return claims.sub ? (claims as { sub: string; session_id: string }) : null;
    } catch {
      return null;
    }
  };
  const byEmail = (email: string) => [...users.values()].find((u) => u.email === email);
  async function createUser(email: string, password: string | null, meta: Record<string, unknown>, anonymous: boolean) {
    const now = new Date().toISOString();
    const u: FakeUser = { id: randomUUID(), email, password, is_anonymous: anonymous, user_metadata: meta, created_at: now, last_sign_in_at: now, confirmed: anonymous || !control.confirmEmail };
    await db.query("insert into auth.users (id, email, raw_user_meta_data, is_anonymous) values ($1, $2, $3, $4)", [u.id, email || null, JSON.stringify(meta), anonymous]);
    users.set(u.id, u);
    return u;
  }

  async function handleAuth(path: string, method: string, url: URL, body: Record<string, any>, who: ReturnType<typeof caller>) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const redirectTo = url.searchParams.get("redirect_to");
    if (path === "signup") {
      if (!body.email) return json(issue(await createUser("", null, {}, true)));
      if (byEmail(body.email)) return authError(422, "user_already_exists");
      const u = await createUser(body.email, body.password, body.data ?? {}, false);
      if (!u.confirmed) {
        outbox.push({ email: u.email, type: "signup", userId: u.id, redirectTo });
        return json(publicUser(u));
      }
      return json(issue(u));
    }
    if (path === "token") {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const found = [...sessions].find(([, s]) => s.refresh === body.refresh_token);
        return found ? json(issue(users.get(found[1].userId)!, found[0])) : authError(400, "refresh_token_not_found");
      }
      const u = byEmail(body.email);
      if (!u || !u.password || u.password !== body.password) return authError(400, "invalid_credentials");
      if (!u.confirmed) return authError(400, "email_not_confirmed");
      return json(issue(u));
    }
    if (path === "recover") {
      const u = byEmail(body.email);
      if (u) outbox.push({ email: u.email, type: "recovery", userId: u.id, redirectTo });
      return json({});
    }
    if (path === "resend") return json({});
    if (path === "verify") {
      const [type, userId] = String(body.token_hash).split(":");
      const u = users.get(userId);
      if (!u) return authError(403, "otp_expired");
      confirm(u, type);
      return json(issue(u));
    }
    const u = who && sessions.has(who.session_id) ? users.get(who.sub) : undefined;
    if (!u || !who) return authError(403, "session_not_found");
    if (path === "logout") {
      const scope = url.searchParams.get("scope") ?? "global";
      for (const [sid, s] of sessions) {
        if (s.userId !== u.id) continue;
        const current = sid === who.session_id;
        if (scope === "global" || (scope === "local") === current) sessions.delete(sid);
      }
      return new Response(null, { status: 204 });
    }
    if (path === "user") {
      if (method === "PUT") {
        if (body.email && byEmail(body.email)) return authError(422, "email_exists");
        if (body.data) u.user_metadata = { ...u.user_metadata, ...body.data };
        if (body.email) {
          u.new_email = body.email;
          if (control.confirmEmail) outbox.push({ email: body.email, type: "email_change", userId: u.id, redirectTo });
          else confirm(u, "email_change");
        }
        if (body.password) {
          if (u.is_anonymous) return authError(422, "validation_failed");
          u.password = body.password;
        }
      }
      return json(publicUser(u));
    }
    return authError(404, "not_found");
  }

  function confirm(u: FakeUser, type: string) {
    u.confirmed = true;
    if (type === "email_change" && u.new_email) {
      u.email = u.new_email;
      delete u.new_email;
      u.is_anonymous = false;
    }
  }

  const ident = (s: string) => {
    if (!/^[a-z_]+$/.test(s)) throw new Error(`identifiant refusé : ${s}`);
    return s;
  };

  async function handleRest(path: string, method: string, url: URL, body: Record<string, unknown>, headers: Headers, who: ReturnType<typeof caller>) {
    try {
      return await asUser(db, who?.sub ?? null, async (tx) => {
        if (path.startsWith("rpc/")) {
          const keys = Object.keys(body).map(ident);
          const args = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
          const values = keys.map((k) => (body[k] !== null && typeof body[k] === "object" ? JSON.stringify(body[k]) : body[k]));
          const r = await tx.query<{ r: unknown }>(`select public.${ident(path.slice(4))}(${args}) as r`, values);
          return json(r.rows[0].r);
        }
        const table = `public.${ident(path)}`;
        const values: unknown[] = [];
        const where: string[] = [];
        for (const [k, v] of url.searchParams) {
          if (v.startsWith("eq.")) where.push(`${ident(k)} = $${values.push(v.slice(3))}`);
        }
        const filter = where.length ? ` where ${where.join(" and ")}` : "";
        const select = url.searchParams.get("select") ?? "*";
        const cols = select === "*" ? "*" : select.split(",").map(ident).join(", ");
        let rows: unknown[];
        if (method === "PATCH") {
          const sets = Object.entries(body).map(([k, v]) => `${ident(k)} = $${values.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v)}`).join(", ");
          rows = (await tx.query<{ r: unknown }>(`with t as (update ${table} set ${sets}${filter} returning ${cols}) select to_jsonb(t) r from t`, values)).rows.map((x) => x.r);
        } else if (method === "POST") {
          const keys = Object.keys(body).map(ident);
          const sql = `with t as (insert into ${table} (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning ${cols}) select to_jsonb(t) r from t`;
          rows = (await tx.query<{ r: unknown }>(sql, keys.map((k) => (body[k] !== null && typeof body[k] === "object" ? JSON.stringify(body[k]) : body[k])))).rows.map((x) => x.r);
        } else if (method === "DELETE") {
          rows = (await tx.query<{ r: unknown }>(`with t as (delete from ${table}${filter} returning ${cols}) select to_jsonb(t) r from t`, values)).rows.map((x) => x.r);
        } else {
          const order = url.searchParams.get("order");
          const [col, dir] = order?.split(".") ?? [];
          const limit = Number(url.searchParams.get("limit")) || 1000;
          const sql = `select to_jsonb(t) r from (select ${cols} from ${table}${filter}${col ? ` order by ${ident(col)} ${dir === "desc" ? "desc" : "asc"}` : ""} limit ${limit}) t`;
          rows = (await tx.query<{ r: unknown }>(sql, values)).rows.map((x) => x.r);
        }
        const range = { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` };
        if (headers.get("accept")?.includes("vnd.pgrst.object")) {
          return rows.length === 1 ? json(rows[0], 200, range) : json({ code: "PGRST116", message: "no rows", details: "The result contains 0 rows" }, 406);
        }
        return json(rows, 200, range);
      });
    } catch (e) {
      const err = e as { code?: string; message: string };
      return json({ code: err.code ?? "", message: err.message, details: null, hint: null }, err.code === "42501" ? 403 : 400);
    }
  }

  const files = new Map<string, { data: ArrayBuffer; type: string }>();

  async function handleStorage(request: Request, url: URL, who: ReturnType<typeof caller>) {
    const path = decodeURIComponent(url.pathname.slice("/storage/v1/object/".length));
    const denied = () => json({ statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }, 400);
    if (request.method === "GET" && path.startsWith("public/")) {
      const file = files.get(path.slice(7));
      return file ? new Response(file.data, { headers: { "content-type": file.type } }) : json({ message: "Object not found" }, 400);
    }
    try {
      if (request.method === "DELETE") {
        const { prefixes } = (await request.json()) as { prefixes: string[] };
        const removed: { name: string }[] = [];
        for (const name of prefixes) {
          const r = await asUser(db, who?.sub ?? null, (tx) => tx.query("delete from storage.objects where bucket_id = $1 and name = $2 returning name", [path, name]));
          if (r.rows.length) {
            files.delete(`${path}/${name}`);
            removed.push({ name });
          }
        }
        return json(removed);
      }
      const [bucket, ...rest] = path.split("/");
      const name = rest.join("/");
      let data: ArrayBuffer;
      let type = request.headers.get("content-type") ?? "";
      if (type.startsWith("multipart/form-data")) {
        const part = [...(await request.formData()).values()].find((v) => typeof v !== "string") as File;
        data = await part.arrayBuffer();
        type = part.type;
      } else data = await request.arrayBuffer();
      await asUser(db, who?.sub ?? null, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]));
      files.set(path, { data, type });
      return json({ Key: path, Id: randomUUID() });
    } catch {
      return denied();
    }
  }

  async function handle(input: string | URL | Request, init?: RequestInit): Promise<Response> {
    if (control.offline) throw new TypeError("Failed to fetch");
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.pathname.startsWith("/storage/v1/object/")) return handleStorage(request, url, caller(request.headers));
    const text = await request.text();
    const body = text ? JSON.parse(text) : {};
    const who = caller(request.headers);
    if (url.pathname.startsWith("/auth/v1/")) return handleAuth(url.pathname.slice(9), request.method, url, body, who);
    if (url.pathname.startsWith("/rest/v1/")) {
      const response = await handleRest(url.pathname.slice(9), request.method, url, body, request.headers, who);
      if (control.dropNextResponse && request.method === "POST") {
        control.dropNextResponse = false;
        throw new TypeError("Failed to fetch");
      }
      return response;
    }
    return json({ message: "not found" }, 404);
  }

  return { db, fetch: handle as typeof fetch, control, outbox, users, sessions, issue, confirm, files };
}
