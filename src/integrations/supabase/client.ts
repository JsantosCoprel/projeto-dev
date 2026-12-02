/**
 * Cliente local compatível com o subconjunto do supabase-js usado no app
 * (from/select/filtros/insert/update/upsert/delete, embeds estilo PostgREST,
 * storage e auth). Grava no navegador via `localDb`.
 *
 * Para ir para produção: trocar este arquivo por
 *   export const supabase = createClient<Database>(URL, ANON_KEY)
 * e aplicar o SQL equivalente ao `src/data/schema.ts`.
 */
import { localDb, type Row } from "@/data/localDb";
import { tableDef, SCHEMA } from "@/data/schema";
import { getCurrentUserId } from "@/data/session";

type PgError = { message: string; code?: string; details?: string; hint?: string };
type Result<T = any> = { data: T; error: PgError | null; count?: number | null; status: number };

export function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const clone = <T,>(v: T): T => (v == null ? v : JSON.parse(JSON.stringify(v)));

// ============================================================================
// Parser do select (PostgREST)
// ============================================================================
type SelNode =
  | { kind: "all" }
  | { kind: "col"; name: string; alias: string }
  | { kind: "embed"; alias: string; table: string; hint?: string; inner: boolean; children: SelNode[] };

function splitTopLevel(s: string, sep = ","): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = false;
  let cur = "";
  for (const ch of s) {
    if (ch === '"') quote = !quote;
    if (!quote) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === sep && depth === 0) {
        out.push(cur);
        cur = "";
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}

const selectCache = new Map<string, SelNode[]>();
function parseSelect(sel: string | undefined): SelNode[] {
  const src = (sel ?? "*").replace(/\s+/g, " ").trim() || "*";
  const hit = selectCache.get(src);
  if (hit) return hit;
  const nodes = splitTopLevel(src).map((tok): SelNode => {
    if (tok === "*") return { kind: "all" };
    const p = tok.indexOf("(");
    if (p >= 0) {
      const head = tok.slice(0, p).trim();
      const inside = tok.slice(p + 1, tok.lastIndexOf(")"));
      let alias = "";
      let rest = head;
      if (head.includes(":")) {
        [alias, rest] = head.split(":").map((x) => x.trim());
      }
      const [table, ...mods] = rest.split("!").map((x) => x.trim());
      const inner = mods.includes("inner");
      const hint = mods.find((m) => m !== "inner" && m !== "left");
      return { kind: "embed", alias: alias || table, table, hint, inner, children: parseSelect(inside) };
    }
    let alias = "";
    let name = tok;
    if (tok.includes(":") && !tok.includes("::")) [alias, name] = tok.split(":").map((x) => x.trim());
    name = name.split("::")[0].trim();
    return { kind: "col", name, alias: alias || name };
  });
  selectCache.set(src, nodes);
  return nodes;
}

// ============================================================================
// Embeds
// ============================================================================
const FAIL = Symbol("inner-fail");

function resolveEmbed(parentTable: string, row: Row, node: Extract<SelNode, { kind: "embed" }>): unknown {
  const parentFks = tableDef(parentTable).fks ?? {};
  // muitos-para-um: a tabela pai tem FK para a embutida
  const m2o = Object.entries(parentFks).filter(
    ([col, fk]) => fk.table === node.table && (!node.hint || node.hint === col || node.hint.includes(col)),
  );
  if (m2o.length) {
    const col = m2o[0][0];
    const target = row[col] == null ? undefined : localDb.rows(node.table).find((r) => r.id === row[col]);
    if (!target) return node.inner ? FAIL : null;
    const proj = project(node.table, target, node.children);
    if (proj === FAIL) return node.inner ? FAIL : null;
    return proj;
  }
  // um-para-muitos: a embutida tem FK para a pai
  const childFks = tableDef(node.table).fks ?? {};
  const o2m = Object.entries(childFks).filter(
    ([col, fk]) => fk.table === parentTable && (!node.hint || node.hint === col || node.hint.includes(col)),
  );
  if (o2m.length) {
    const col = o2m[0][0];
    const kids = localDb
      .rows(node.table)
      .filter((r) => r[col] === row.id)
      .map((r) => project(node.table, r, node.children))
      .filter((r) => r !== FAIL);
    if (node.inner && kids.length === 0) return FAIL;
    return kids;
  }
  return node.inner ? FAIL : null;
}

function project(table: string, row: Row, nodes: SelNode[]): Row | typeof FAIL {
  const out: Row = {};
  for (const n of nodes) {
    if (n.kind === "all") Object.assign(out, row);
    else if (n.kind === "col") out[n.alias] = row[n.name] === undefined ? null : row[n.name];
    else {
      const v = resolveEmbed(table, row, n);
      if (v === FAIL) return FAIL;
      out[n.alias] = v;
    }
  }
  return out;
}

// ============================================================================
// Filtros
// ============================================================================
type Pred = (row: Row) => boolean;

function getPath(row: Row, path: string): unknown {
  if (!path.includes(".")) return row[path];
  return path.split(".").reduce<any>((acc, k) => (acc == null ? acc : acc[k]), row);
}

function looseEq(a: unknown, b: unknown) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a === "boolean" || typeof b === "boolean") return String(a) === String(b);
  return String(a) === String(b);
}

function cmp(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const na = Number(a);
  const nb = Number(b);
  if (typeof a === "number" || typeof b === "number") {
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  }
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function likeToRegex(pattern: string, ci: boolean) {
  const esc = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${esc}$`, ci ? "is" : "s");
}

function parseLiteral(v: string): unknown {
  const s = v.trim();
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1);
  if (s === "null") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  return s;
}

function parseList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  const s = String(v).trim().replace(/^\(/, "").replace(/\)$/, "");
  return splitTopLevel(s).map(parseLiteral);
}

function opPred(col: string, op: string, value: unknown): Pred {
  switch (op) {
    case "eq":
      return (r) => looseEq(getPath(r, col), value);
    case "neq":
      return (r) => !looseEq(getPath(r, col), value);
    case "gt":
      return (r) => getPath(r, col) != null && cmp(getPath(r, col), value) > 0;
    case "gte":
      return (r) => getPath(r, col) != null && cmp(getPath(r, col), value) >= 0;
    case "lt":
      return (r) => getPath(r, col) != null && cmp(getPath(r, col), value) < 0;
    case "lte":
      return (r) => getPath(r, col) != null && cmp(getPath(r, col), value) <= 0;
    case "like":
    case "ilike": {
      const re = likeToRegex(String(value), op === "ilike");
      return (r) => {
        const v = getPath(r, col);
        return v != null && re.test(String(v));
      };
    }
    case "is":
      return (r) => {
        const v = getPath(r, col);
        if (value === null || value === "null") return v == null;
        return looseEq(v, value);
      };
    case "in": {
      const list = parseList(value);
      return (r) => list.some((x) => looseEq(getPath(r, col), x));
    }
    case "cs":
    case "contains": {
      const list = Array.isArray(value) ? value : parseList(value);
      return (r) => {
        const v = getPath(r, col);
        return Array.isArray(v) && list.every((x) => v.some((y) => looseEq(y, x)));
      };
    }
    case "ov":
    case "overlaps": {
      const list = Array.isArray(value) ? value : parseList(value);
      return (r) => {
        const v = getPath(r, col);
        return Array.isArray(v) && list.some((x) => v.some((y) => looseEq(y, x)));
      };
    }
    default:
      console.warn(`[localDb] operador não suportado: ${op}`);
      return () => true;
  }
}

/** `a.eq.1,b.ilike."%x%",and(c.eq.2,d.is.null)` */
function parseOr(expr: string): Pred {
  const parts = splitTopLevel(expr).map((p): Pred => {
    if (p.startsWith("and(")) {
      const preds = splitTopLevel(p.slice(4, -1)).map((x) => parseOr(x));
      return (r) => preds.every((fn) => fn(r));
    }
    if (p.startsWith("or(")) return parseOr(p.slice(3, -1));
    const m = p.match(/^([^.]+)\.(not\.)?([a-z]+)\.(.*)$/s);
    if (!m) return () => false;
    const [, col, neg, op, raw] = m;
    const value = op === "in" ? raw : parseLiteral(raw);
    const fn = opPred(col, op, value);
    return neg ? (r) => !fn(r) : fn;
  });
  return (r) => parts.some((fn) => fn(r));
}

// ============================================================================
// Mutações: defaults, unicidade, triggers, cascata
// ============================================================================
function withDefaults(table: string, input: Row): Row {
  const def = tableDef(table);
  const nowIso = new Date().toISOString();
  const row: Row = {};
  if (!def.pk) row.id = uuid();
  row.created_at = nowIso;
  if (def.hasUpdatedAt) row.updated_at = nowIso;
  for (const [k, v] of Object.entries(def.defaults ?? {})) {
    row[k] = typeof v === "function" ? (v as () => unknown)() : clone(v);
  }
  for (const [k, v] of Object.entries(input)) if (v !== undefined) row[k] = v;
  return row;
}

function uniqueKeys(table: string): string[][] {
  const def = tableDef(table);
  const keys: string[][] = [...(def.unique ?? [])];
  keys.push(def.pk ?? ["id"]);
  return keys;
}

function findConflict(table: string, row: Row, rows: Row[], ignore?: Row): Row | undefined {
  for (const key of uniqueKeys(table)) {
    const hit = rows.find((r) => r !== ignore && key.every((k) => row[k] != null && looseEq(r[k], row[k])));
    if (hit) return hit;
  }
  return undefined;
}

const dupError = (table: string): PgError => ({
  code: "23505",
  message: `duplicate key value violates unique constraint on "${table}"`,
});

type Trigger = (row: Row) => void;
const beforeInsert: Record<string, Trigger[]> = {};
const afterInsert: Record<string, Trigger[]> = {};

export function registerTrigger(when: "before" | "after", table: string, fn: Trigger) {
  const reg = when === "before" ? beforeInsert : afterInsert;
  (reg[table] ||= []).push(fn);
}

function deleteRows(table: string, victims: Row[]) {
  if (!victims.length) return;
  const set = new Set(victims);
  localDb.replace(
    table,
    localDb.rows(table).filter((r) => !set.has(r)),
  );
  const ids = victims.map((v) => v.id).filter(Boolean);
  if (!ids.length) return;
  for (const [child, def] of Object.entries(SCHEMA)) {
    for (const [col, fk] of Object.entries(def.fks ?? {})) {
      if (fk.table !== table) continue;
      const kids = localDb.rows(child).filter((r) => ids.includes(r[col]));
      if (!kids.length) continue;
      if (fk.onDelete === "cascade") deleteRows(child, kids);
      else {
        kids.forEach((k) => (k[col] = null));
        localDb.touch(child);
      }
    }
  }
}

// ============================================================================
// Query builder
// ============================================================================
type Op = "select" | "insert" | "update" | "upsert" | "delete";

class LocalQuery implements PromiseLike<Result> {
  private op: Op = "select";
  private selectStr: string | undefined;
  private returning = false;
  private preds: Pred[] = [];
  private orders: { col: string; asc: boolean; nullsFirst?: boolean; foreign?: string }[] = [];
  private lim: number | null = null;
  private rng: [number, number] | null = null;
  private mode: "many" | "single" | "maybeSingle" = "many";
  private countMode: string | null = null;
  private head = false;
  private payload: Row | Row[] | null = null;
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};

  constructor(private table: string) {}

  // ---- operação
  select(cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") this.selectStr = cols;
    else {
      this.returning = true;
      this.selectStr = cols;
    }
    if (opts?.count) this.countMode = opts.count;
    if (opts?.head) this.head = true;
    return this;
  }
  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = values;
    return this;
  }
  update(values: Row) {
    this.op = "update";
    this.payload = values;
    return this;
  }
  upsert(values: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = values;
    this.upsertOpts = opts ?? {};
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }

  // ---- filtros
  eq(col: string, v: unknown) { this.preds.push(opPred(col, "eq", v)); return this; }
  neq(col: string, v: unknown) { this.preds.push(opPred(col, "neq", v)); return this; }
  gt(col: string, v: unknown) { this.preds.push(opPred(col, "gt", v)); return this; }
  gte(col: string, v: unknown) { this.preds.push(opPred(col, "gte", v)); return this; }
  lt(col: string, v: unknown) { this.preds.push(opPred(col, "lt", v)); return this; }
  lte(col: string, v: unknown) { this.preds.push(opPred(col, "lte", v)); return this; }
  like(col: string, v: string) { this.preds.push(opPred(col, "like", v)); return this; }
  ilike(col: string, v: string) { this.preds.push(opPred(col, "ilike", v)); return this; }
  is(col: string, v: unknown) { this.preds.push(opPred(col, "is", v)); return this; }
  in(col: string, v: unknown[]) { this.preds.push(opPred(col, "in", v)); return this; }
  contains(col: string, v: unknown) { this.preds.push(opPred(col, "cs", v)); return this; }
  overlaps(col: string, v: unknown) { this.preds.push(opPred(col, "ov", v)); return this; }
  match(obj: Row) {
    for (const [k, v] of Object.entries(obj)) this.eq(k, v);
    return this;
  }
  not(col: string, op: string, v: unknown) {
    const fn = opPred(col, op, op === "in" ? v : typeof v === "string" ? parseLiteral(v) : v);
    this.preds.push((r) => !fn(r));
    return this;
  }
  filter(col: string, op: string, v: unknown) {
    const neg = op.startsWith("not.");
    const real = neg ? op.slice(4) : op;
    const fn = opPred(col, real, typeof v === "string" && real !== "in" ? parseLiteral(v) : v);
    this.preds.push(neg ? (r) => !fn(r) : fn);
    return this;
  }
  or(expr: string) {
    this.preds.push(parseOr(expr));
    return this;
  }

  // ---- modificadores
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string }) {
    this.orders.push({
      col,
      asc: opts?.ascending !== false,
      nullsFirst: opts?.nullsFirst,
      foreign: opts?.referencedTable ?? opts?.foreignTable,
    });
    return this;
  }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.rng = [from, to]; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybeSingle"; return this; }
  returns() { return this; }
  abortSignal() { return this; }
  throwOnError() { return this; }

  then<A = Result, B = never>(
    onfulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: any) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return Promise.resolve()
      .then(() => this.execute())
      .then(onfulfilled, onrejected);
  }

  // ---- execução
  private matches(): Row[] {
    return localDb.rows(this.table).filter((r) => this.preds.every((p) => p(r)));
  }

  private sortRows(rows: Row[], col: string, asc: boolean, nullsFirst?: boolean) {
    const nf = nullsFirst ?? !asc;
    rows.sort((a, b) => {
      const va = getPath(a, col);
      const vb = getPath(b, col);
      if (va == null && vb == null) return 0;
      if (va == null) return nf ? -1 : 1;
      if (vb == null) return nf ? 1 : -1;
      const c = cmp(va, vb);
      return asc ? c : -c;
    });
  }

  private shape(raw: Row[]): Row[] {
    const nodes = parseSelect(this.selectStr);
    // ordena pelo registro original (colunas podem não estar no select)
    const base = [...raw];
    for (const o of [...this.orders].reverse()) if (!o.foreign) this.sortRows(base, o.col, o.asc, o.nullsFirst);
    let out = base.map((r) => project(this.table, r, nodes)).filter((r): r is Row => r !== FAIL);
    for (const o of this.orders) {
      if (!o.foreign) continue;
      for (const r of out) if (Array.isArray(r[o.foreign])) this.sortRows(r[o.foreign], o.col, o.asc, o.nullsFirst);
    }
    if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim != null) out = out.slice(0, this.lim);
    return clone(out);
  }

  private finish(rows: Row[] | null, count?: number): Result {
    if (rows === null) return { data: null, error: null, count: count ?? null, status: 204 };
    if (this.mode === "single") {
      if (rows.length !== 1)
        return {
          data: null,
          error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" },
          status: 406,
        };
      return { data: rows[0], error: null, status: 200 };
    }
    if (this.mode === "maybeSingle") {
      if (rows.length > 1)
        return { data: null, error: { code: "PGRST116", message: "multiple rows returned" }, status: 406 };
      return { data: rows[0] ?? null, error: null, status: 200 };
    }
    return { data: rows, error: null, count: count ?? null, status: 200 };
  }

  private execute(): Result {
    try {
      switch (this.op) {
        case "select": {
          const raw = this.matches();
          if (this.head) {
            const n = parseSelect(this.selectStr).some((n) => n.kind === "embed" && n.inner)
              ? this.shape(raw).length
              : raw.length;
            return { data: null, error: null, count: n, status: 200 };
          }
          const rows = this.shape(raw);
          return this.finish(rows, this.countMode ? rows.length : undefined);
        }
        case "insert": {
          const list = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
          const all = localDb.rows(this.table);
          const created: Row[] = [];
          for (const input of list) {
            const row = withDefaults(this.table, input);
            (beforeInsert[this.table] ?? []).forEach((fn) => fn(row));
            if (findConflict(this.table, row, [...all, ...created]))
              return { data: null, error: dupError(this.table), status: 409 };
            created.push(row);
          }
          all.push(...created);
          localDb.touch(this.table);
          created.forEach((row) => (afterInsert[this.table] ?? []).forEach((fn) => fn(row)));
          return this.returning ? this.finish(this.shapeRows(created)) : this.finish(null);
        }
        case "upsert": {
          const list = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
          const keyCols = this.upsertOpts.onConflict
            ? this.upsertOpts.onConflict.split(",").map((s) => s.trim())
            : tableDef(this.table).pk ?? ["id"];
          const all = localDb.rows(this.table);
          const touched: Row[] = [];
          for (const input of list) {
            const hit = all.find((r) => keyCols.every((k) => input[k] != null && looseEq(r[k], input[k])));
            if (hit) {
              if (!this.upsertOpts.ignoreDuplicates) {
                Object.assign(hit, input);
                if (tableDef(this.table).hasUpdatedAt) hit.updated_at = new Date().toISOString();
              }
              touched.push(hit);
            } else {
              const row = withDefaults(this.table, input);
              (beforeInsert[this.table] ?? []).forEach((fn) => fn(row));
              all.push(row);
              touched.push(row);
              (afterInsert[this.table] ?? []).forEach((fn) => fn(row));
            }
          }
          localDb.touch(this.table);
          return this.returning ? this.finish(this.shapeRows(touched)) : this.finish(null);
        }
        case "update": {
          const rows = this.matches();
          const patch = this.payload as Row;
          const all = localDb.rows(this.table);
          for (const r of rows) {
            const next = { ...r, ...patch };
            if (findConflict(this.table, next, all, r)) return { data: null, error: dupError(this.table), status: 409 };
          }
          const stamp = tableDef(this.table).hasUpdatedAt ? { updated_at: new Date().toISOString() } : {};
          for (const r of rows) Object.assign(r, clone(patch), "updated_at" in patch ? {} : stamp);
          localDb.touch(this.table);
          return this.returning ? this.finish(this.shapeRows(rows)) : this.finish(null);
        }
        case "delete": {
          const rows = this.matches();
          const snapshot = this.returning ? this.shapeRows(rows) : null;
          deleteRows(this.table, rows);
          return snapshot ? this.finish(snapshot) : this.finish(null);
        }
      }
    } catch (e) {
      console.error("[localDb]", e);
      return { data: null, error: { message: e instanceof Error ? e.message : String(e) }, status: 500 };
    }
  }

  private shapeRows(rows: Row[]): Row[] {
    const nodes = parseSelect(this.selectStr);
    return clone(rows.map((r) => project(this.table, r, nodes)).filter((r): r is Row => r !== FAIL));
  }
}

// ============================================================================
// Storage (arquivos em IndexedDB, servidos pelo service worker /sw-storage.js)
// ============================================================================
const STORAGE_PREFIX = "/storage/v1/object/sign/";
const blobUrlCache = new Map<string, string>();

function storageUrl(bucket: string, path: string) {
  return `${location.origin}${STORAGE_PREFIX}${bucket}/${path.split("/").map(encodeURIComponent).join("/")}?token=local`;
}

async function signedUrlFor(bucket: string, path: string): Promise<string | null> {
  const blob = await localDb.files.get(`${bucket}/${path}`);
  if (!blob) return null;
  if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) return storageUrl(bucket, path);
  const key = `${bucket}/${path}`;
  if (!blobUrlCache.has(key)) blobUrlCache.set(key, URL.createObjectURL(blob));
  return blobUrlCache.get(key)!;
}

function bucketApi(bucket: string) {
  return {
    async upload(path: string, file: Blob, opts?: { upsert?: boolean }) {
      if (!opts?.upsert && (await localDb.files.get(`${bucket}/${path}`)))
        return { data: null, error: { message: "The resource already exists", statusCode: "409" } };
      await localDb.files.put(`${bucket}/${path}`, file);
      return { data: { path, id: path, fullPath: `${bucket}/${path}` }, error: null };
    },
    async createSignedUrl(path: string, _ttl?: number) {
      const signedUrl = await signedUrlFor(bucket, path);
      return signedUrl
        ? { data: { signedUrl }, error: null }
        : { data: null, error: { message: "Object not found", statusCode: "404" } };
    },
    async createSignedUrls(paths: string[], _ttl?: number) {
      const data = await Promise.all(
        paths.map(async (path) => {
          const signedUrl = await signedUrlFor(bucket, path);
          return { path, signedUrl: signedUrl ?? "", error: signedUrl ? null : "Object not found" };
        }),
      );
      return { data, error: null as { message: string } | null };
    },
    getPublicUrl(path: string) {
      return { data: { publicUrl: storageUrl(bucket, path) } };
    },
    async download(path: string) {
      const blob = await localDb.files.get(`${bucket}/${path}`);
      return blob ? { data: blob, error: null } : { data: null, error: { message: "Object not found" } };
    },
    async remove(paths: string[]) {
      for (const p of paths) {
        await localDb.files.remove(`${bucket}/${p}`);
        const k = `${bucket}/${p}`;
        if (blobUrlCache.has(k)) URL.revokeObjectURL(blobUrlCache.get(k)!);
        blobUrlCache.delete(k);
      }
      return { data: paths.map((name) => ({ name })), error: null };
    },
  };
}

// ============================================================================
// RPC / auth / realtime
// ============================================================================
type RpcFn = (args: Row) => unknown;
const rpcs: Record<string, RpcFn> = {};
export function registerRpc(name: string, fn: RpcFn) {
  rpcs[name] = fn;
}

function currentUser() {
  const id = getCurrentUserId();
  if (!id) return null;
  const p = localDb.rows("profiles").find((r) => r.id === id);
  return { id, email: p?.email ?? null, user_metadata: { nome: p?.nome } };
}

const noopChannel = () => {
  const ch: any = {
    on: () => ch,
    subscribe: (cb?: (s: string) => void) => {
      cb?.("SUBSCRIBED");
      return ch;
    },
    unsubscribe: async () => "ok",
    send: async () => "ok",
  };
  return ch;
};

export const supabase = {
  from: (table: string) => new LocalQuery(table),
  async rpc(name: string, args: Row = {}) {
    const fn = rpcs[name];
    if (!fn) return { data: null, error: null };
    try {
      return { data: clone(await fn(args)), error: null };
    } catch (e) {
      return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
    }
  },
  storage: { from: bucketApi },
  auth: {
    async getUser() {
      return { data: { user: currentUser() }, error: null };
    },
    async getSession() {
      const user = currentUser();
      return { data: { session: user ? { user } : null }, error: null };
    },
    async refreshSession() {
      return { data: {}, error: null };
    },
    onAuthStateChange() {
      return { data: { subscription: { unsubscribe() {} } } };
    },
  },
  channel: (_name: string) => noopChannel(),
  removeChannel: async (_ch: unknown) => "ok",
  removeAllChannels: async () => [],
};

export type LocalSupabase = typeof supabase;
