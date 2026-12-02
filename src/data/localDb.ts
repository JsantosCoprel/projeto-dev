/**
 * Banco local do modo teste: tabelas em localStorage, arquivos em IndexedDB.
 * Tudo passa pelo cliente compatível com Supabase (`@/integrations/supabase/client`);
 * páginas e services não usam este arquivo direto.
 */
import { del, get, keys, set, createStore } from "idb-keyval";

export type Row = Record<string, any>;
type Tables = Record<string, Row[]>;

const STORAGE_KEY = "portal-dev-coprel:db:v1";
const CHANNEL = "portal-dev-coprel:db";
const fileStore = typeof indexedDB !== "undefined" ? createStore("portal-dev-coprel", "arquivos") : undefined;

let tables: Tables = load();
const listeners = new Set<(table: string | null) => void>();
const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;

channel?.addEventListener("message", (ev) => {
  // Outra aba gravou: recarrega e avisa a UI.
  tables = load();
  const table = (ev.data && ev.data.table) || null;
  listeners.forEach((fn) => fn(table));
});

function load(): Tables {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Tables) : {};
  } catch {
    return {};
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingTables = new Set<string>();

function persist(table: string) {
  pendingTables.add(table);
  if (saveTimer) return;
  // Agrupa gravações da mesma rodada (ex.: reordenar várias listas).
  saveTimer = setTimeout(flush, 0);
}

function flush() {
  saveTimer = null;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tables));
  } catch (e) {
    console.error("[localDb] falha ao salvar (limite do navegador?)", e);
  }
  const changed = [...pendingTables];
  pendingTables = new Set();
  for (const t of changed) channel?.postMessage({ table: t });
}

export const localDb = {
  rows(table: string): Row[] {
    if (!tables[table]) tables[table] = [];
    return tables[table];
  },
  replace(table: string, rows: Row[]) {
    tables[table] = rows;
    persist(table);
  },
  /** Marca a tabela como alterada (grava e avisa as outras abas). */
  touch(table: string) {
    persist(table);
  },
  subscribe(fn: (table: string | null) => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  isEmpty() {
    return Object.keys(tables).length === 0;
  },
  /** Snapshot completo (backup JSON). Arquivos vão em base64. */
  async exportAll() {
    const files: Record<string, { type: string; data: string }> = {};
    if (fileStore) {
      for (const k of await keys(fileStore)) {
        const blob = (await get(k, fileStore)) as Blob | undefined;
        if (blob) files[String(k)] = { type: blob.type, data: await blobToBase64(blob) };
      }
    }
    return { versao: 1, exportado_em: new Date().toISOString(), tabelas: tables, arquivos: files };
  },
  async importAll(dump: { tabelas: Tables; arquivos?: Record<string, { type: string; data: string }> }) {
    tables = dump.tabelas || {};
    flushNow();
    if (fileStore && dump.arquivos) {
      for (const [k, v] of Object.entries(dump.arquivos)) {
        await set(k, base64ToBlob(v.data, v.type), fileStore);
      }
    }
    listeners.forEach((fn) => fn(null));
  },
  async resetAll() {
    tables = {};
    flushNow();
    if (fileStore) for (const k of await keys(fileStore)) await del(k, fileStore);
    listeners.forEach((fn) => fn(null));
  },
  flushNow,
  files: {
    async put(path: string, blob: Blob) {
      if (!fileStore) throw new Error("IndexedDB indisponível");
      await set(path, blob, fileStore);
    },
    async get(path: string): Promise<Blob | undefined> {
      if (!fileStore) return undefined;
      return (await get(path, fileStore)) as Blob | undefined;
    },
    async remove(path: string) {
      if (fileStore) await del(path, fileStore);
    },
  },
};

function flushNow() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  pendingTables = new Set(Object.keys(tables));
  flush();
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}
