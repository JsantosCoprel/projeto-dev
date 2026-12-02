/**
 * Filtros do quadro Kanban na query string (compartilháveis).
 * Preserva outros params (ex.: card=).
 * Params ausentes → fallback (localStorage); params presentes → URL.
 */

export type BoardDueFilter = "" | "late" | "week" | "none";

export type BoardUrlFilters = {
  q: string;
  person: string;
  due: BoardDueFilter;
  labelIds: string[];
  apenasMinhas: boolean;
};

export const EMPTY_BOARD_URL_FILTERS: BoardUrlFilters = {
  q: "",
  person: "",
  due: "",
  labelIds: [],
  apenasMinhas: false,
};

function parseDue(raw: string | null): BoardDueFilter {
  if (raw === "late" || raw === "week" || raw === "none") return raw;
  return "";
}

/**
 * Lê filtros da URL.
 * Param ausente → valor do `fallback` (prefs do quadro).
 * Param presente → valor da URL.
 */
export function parseBoardUrlFilters(
  params: URLSearchParams,
  fallback: BoardUrlFilters,
): BoardUrlFilters {
  const qParam = params.get("q");
  const personParam = params.get("person");
  const dueParam = params.get("due");
  const labelsParam = params.get("labels");
  const mineParam = params.get("mine");

  return {
    q: qParam === null ? fallback.q : qParam.trim(),
    person: personParam === null ? fallback.person : personParam.trim(),
    due: dueParam === null ? fallback.due : parseDue(dueParam),
    labelIds:
      labelsParam === null
        ? [...fallback.labelIds]
        : labelsParam
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
    apenasMinhas:
      mineParam === null
        ? fallback.apenasMinhas
        : mineParam === "1" || mineParam === "true",
  };
}

/** Escreve filtros na URL sem apagar `card` nem outros params. */
export function applyBoardUrlFilters(
  params: URLSearchParams,
  filters: BoardUrlFilters,
): URLSearchParams {
  const next = new URLSearchParams(params);
  if (filters.q) next.set("q", filters.q);
  else next.delete("q");

  if (filters.person) next.set("person", filters.person);
  else next.delete("person");

  if (filters.due) next.set("due", filters.due);
  else next.delete("due");

  if (filters.labelIds.length) next.set("labels", filters.labelIds.join(","));
  else next.delete("labels");

  if (filters.apenasMinhas) next.set("mine", "1");
  else next.set("mine", "0");

  return next;
}

export function boardFiltersActive(f: BoardUrlFilters): boolean {
  return !!(f.q || f.person || f.due || f.labelIds.length || f.apenasMinhas);
}

/** True se a URL traz algum param de filtro do quadro. */
export function boardUrlHasFilterParams(params: URLSearchParams): boolean {
  return (
    params.has("q") ||
    params.has("person") ||
    params.has("due") ||
    params.has("labels") ||
    params.has("mine")
  );
}
