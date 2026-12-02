/**
 * Texto do "adicionar cartão": uma linha = um cartão (colar lista cria vários).
 * Remove marcadores comuns ("- ", "* ", "1. ", "[ ] ").
 */
export function parseCardTitlesFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•]|\d+[.)]|\[[ xX]?\])\s+/, "")
        .trim(),
    )
    .filter(Boolean)
    .map((l) => l.slice(0, 500));
}
