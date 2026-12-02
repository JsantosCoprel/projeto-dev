/** Tempo útil (expediente seg–sex) entre duas datas, em minutos. */
const INICIO_MIN = 8 * 60; // 08:00
const FIM_MIN = 18 * 60; // 18:00

export function expedienteLabel(): string {
  return "seg–sex, 08h–18h";
}

export function minutosUteis(
  inicio: string | Date | null | undefined,
  fim: string | Date | null | undefined,
): number | null {
  if (!inicio || !fim) return null;
  const a = new Date(inicio);
  const b = new Date(fim);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b <= a) return 0;
  let total = 0;
  const cur = new Date(a);
  cur.setHours(0, 0, 0, 0);
  while (cur <= b) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) {
      const dayStart = new Date(cur.getTime() + INICIO_MIN * 60000);
      const dayEnd = new Date(cur.getTime() + FIM_MIN * 60000);
      const s = Math.max(dayStart.getTime(), a.getTime());
      const e = Math.min(dayEnd.getTime(), b.getTime());
      if (e > s) total += (e - s) / 60000;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return Math.round(total);
}

export function formatarMinutosUteis(min: number | null | undefined): string {
  if (min == null) return "—";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 10) return m ? `${h}h ${m}min` : `${h}h`;
  const dias = Math.floor(h / 10);
  const resto = h % 10;
  return resto ? `${dias}d ${resto}h úteis` : `${dias}d úteis`;
}
