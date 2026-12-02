/** Data civil (YYYY-MM-DD) no fuso de Brasília, para comparar prazos por dia. */
const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function civilDateKeyInMarketingTz(d: string | Date | null | undefined): string | null {
  if (!d) return null;
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return null;
  return fmt.format(date);
}

export const civilDateKey = civilDateKeyInMarketingTz;
