# Kanban — consertar a fluidez do drag dos cards

Diagnóstico do drag-and-drop do quadro (`/quadros/board/:id`) e as mudanças a aplicar.
Stack: `@dnd-kit/core@6.3` + `@dnd-kit/sortable@10`.

Arquivos envolvidos:

- `src/pages/BoardKanban.tsx` — `DndContext`, collision detection, `onDragStart/Over/End`
- `src/components/kanban/ListColumn.tsx` — droppable da coluna + `SortableContext` vertical
- `src/components/kanban/SortableCard.tsx` — `useSortable` do cartão
- `src/components/kanban/CardView.tsx` — visual do cartão e o placeholder de drag
- `src/lib/board-dnd.ts` — helpers de id/índice
- `src/services/kanbanService.ts` — `buscarBoardBundle`, `atualizarPosicaoCard`

---

## Resumo das causas

| # | Causa | Sintoma que o usuário vê |
|---|---|---|
| 1 | `MeasuringStrategy.WhileDragging` com cartões trocando de coluna no meio do arrasto | os retângulos medidos ficam velhos → o alvo é o cartão errado; tremida |
| 2 | Placeholder do cartão arrastado tem `min-h-[75px]` em vez da altura real | a coluna encolhe no `dragstart`, tudo desloca, o buraco não tem o tamanho do cartão |
| 3 | `resolveInsertAt` nunca insere **abaixo** do cartão sob o cursor | não consegue descer um cartão; impossível soltar no fim de coluna cheia |
| 4 | `collisionDetection` mistura métricas: coluna por ponteiro, cartão por `closestCenter` | encaixa 1–2 posições fora de onde o cursor está |
| 5 | `startTransition` no `setCards` do `onDragOver` | reordenação otimista atrasa/é interrompida → cartão vai e volta |
| 6 | `onDragEnd` recalcula o índice do zero, ignorando o preview do `onDragOver` | solta e o cartão cai em outro lugar |
| 7 | `CSS.Transform` (inclui `scaleX/scaleY`) em vez de `CSS.Translate` | cartões esticam/achatam durante o sort |
| 8 | `insertIndexFromPointerY` faz `querySelector` + `getBoundingClientRect` por cartão a cada `dragover` | layout thrashing a ~60 eventos/s |
| 9 | `touchAction: "manipulation"` no draggable | no toque o browser disputa o gesto com o drag |
| 10 | Droppable só na área de scroll, sem zona de append | em coluna cheia não existe espaço vazio para soltar no fim |
| 11 | Overlay `w-[276px] scale-[1.03]` vs. cartão real de 262px | o cartão flutuante não bate com o buraco |
| 12 | `.order("posicao")` sem desempate + `midPosition` queimando precisão de float | depois de muitos arrastes os cartões trocam de lugar sozinhos no reload |
| 13 | Refetch do `board-bundle` sobrescreve o estado otimista durante o arrasto | cartão volta para a posição antiga no meio do drag |

As causas 1–4 explicam quase tudo do "não se encaixa direito". A 5 e a 6 explicam o "bugado".

---

## 1. `MeasuringStrategy.Always` (1 linha, maior impacto)

`src/pages/BoardKanban.tsx` — no `<DndContext>` (~linha 2015):

```diff
-            measuring={{ droppable: { strategy: MeasuringStrategy.WhileDragging } }}
+            // Cartões mudam de coluna/ordem DURANTE o arrasto: os rects precisam
+            // ser remedidos a cada render, senão a colisão usa posição velha.
+            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
```

`WhileDragging` mede os droppables **uma vez** no `dragstart` e só remede quando o
conjunto de containers muda. Como o `onDragOver` reordena os cartões otimisticamente, o
DOM se move mas o dnd-kit continua comparando o ponteiro com os retângulos do início do
arrasto. `Always` é o que o exemplo oficial multi-container do dnd-kit usa, exatamente por
isso.

---

## 2. Placeholder com a altura real do cartão

`src/components/kanban/CardView.tsx` — hoje (linhas ~91–98):

```tsx
if (draggingPlaceholder) {
  return (
    <div
      className="min-h-[75px] rounded-[10px] border-2 border-dashed border-primary/45 bg-primary/8"
      aria-hidden
    />
  );
}
```

Um cartão com etiquetas, prazo, membros e capa passa de 130px. O placeholder de 75px
encolhe a coluna no instante do `dragstart`: todos os cartões abaixo sobem, os rects
medidos ficam errados e `active.rect.current.translated` passa a ter uma altura que não
existe mais.

**Correção:** manter a árvore real no DOM (altura idêntica, garantida) e só esconder,
desenhando o tracejado por cima.

1. Remover o `if (draggingPlaceholder) { ... }` das linhas ~91–98.
2. Trocar o `return (` da linha ~100 por `const body = (`.
3. No fim do componente (depois do `);` que fecha esse JSX, linha ~247), acrescentar:

```tsx
  // Placeholder: mesma árvore (logo, MESMA ALTURA), só invisível, com o
  // tracejado sobreposto. Evita o salto de layout do min-h fixo.
  if (draggingPlaceholder) {
    return (
      <div className="relative" aria-hidden>
        <div className="invisible">{body}</div>
        <div className="absolute inset-0 rounded-[10px] border-2 border-dashed border-primary/45 bg-primary/[0.08]" />
      </div>
    );
  }

  return body;
}
```

---

## 3. Índice de inserção: permitir soltar **abaixo** do cartão alvo

`src/pages/BoardKanban.tsx` (~linha 793). O código atual:

```tsx
const overCardIndex = siblings.findIndex((c) => c.id === overId);
if (overCardIndex >= 0) return overCardIndex;
```

`siblings` **exclui** o cartão ativo, então `insertAt = overCardIndex` sempre coloca o
cartão **acima** do alvo. Para descer é preciso passar o ponteiro pelo cartão *seguinte* —
e se o alvo é o último da coluna, não existe cartão seguinte: **não há como soltar no
fim**.

Substituir `resolveInsertAt` inteira por:

```tsx
/**
 * Índice de inserção em `siblings` (que NÃO contém o cartão ativo).
 * Sobre um cartão: acima ou abaixo dele conforme o topo do retângulo arrastado
 * já passou do meio do alvo — receita oficial do dnd-kit multi-container.
 * Sobre a coluna / o espaçador de fim: anexa no fim.
 */
const resolveInsertAt = (
  siblings: Card[],
  overId: string,
  activeTop: number | null,
  overRect: { top: number; height: number } | null,
): number => {
  const overIndex = siblings.findIndex((c) => c.id === overId);
  if (overIndex < 0) return siblings.length;
  if (activeTop == null || !overRect) return overIndex;
  const isBelow = activeTop > overRect.top + overRect.height / 2;
  return isBelow ? overIndex + 1 : overIndex;
};
```

E nas duas chamadas (`onDragOver` ~linha 848 e `onDragEnd` ~linha 963), trocar:

```diff
-    const pointerY = dragPointerY(active.rect.current.translated);
-    const insertAt = resolveInsertAt(siblings, overId, overList, pointerY);
+    const activeTop = active.rect.current.translated?.top ?? null;
+    const insertAt = resolveInsertAt(siblings, overId, activeTop, over.rect ?? null);
```

(no `onDragEnd` a variável da lista chama `listId`, não `overList` — o novo
`resolveInsertAt` não recebe mais a lista.)

Com isso `insertIndexFromPointerY` e `dragPointerY` saem do caminho quente — sem
`querySelector` nem `getBoundingClientRect` por evento (causa #8). Pode deixar as duas
funções em `src/lib/board-dnd.ts` (ninguém mais chama) ou apagá-las, junto dos imports em
`BoardKanban.tsx`.

---

## 4. Collision detection com uma métrica só (o ponteiro)

`src/pages/BoardKanban.tsx` (~linhas 639–692). O problema: o container é escolhido por
`pointerWithin` (ponteiro) e, quando o container ganha, o cartão é escolhido por
`closestCenter` (centro do retângulo **arrastado**). São dois sistemas de coordenadas
diferentes — com o overlay rotacionado e o grab offset, o centro do retângulo arrastado
fica longe do cursor, e o slot sai 1–2 posições fora.

Além disso o droppable `drop:<listId>` envolve os cartões, então `pointerWithin` devolve
**os dois**; quando o ponteiro está no meio vertical de uma coluna alta, o centro do
container fica mais perto do cursor que o centro do cartão e o container vence.

Adicionar o helper acima do componente (junto de `CARD_DROP_ANIMATION`):

```tsx
/** Cartão mais próximo no eixo Y do PONTEIRO, usando os rects que o dnd-kit já mediu. */
function nearestCardByPointerY(
  args: Parameters<CollisionDetection>[0],
  cardIds: string[],
): Collision | null {
  const { pointerCoordinates, droppableRects, droppableContainers } = args;
  if (!pointerCoordinates || cardIds.length === 0) return null;
  let best: Collision | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const id of cardIds) {
    const rect = droppableRects.get(id);
    if (!rect) continue;
    const container = droppableContainers.find((c) => String(c.id) === id);
    if (!container) continue;
    const dist = Math.abs(pointerCoordinates.y - (rect.top + rect.height / 2));
    if (dist < bestDist) {
      bestDist = dist;
      best = { id, data: { droppableContainer: container, value: dist } };
    }
  }
  return best;
}
```

E substituir `boardCollisionDetection` por:

```tsx
const boardCollisionDetection: CollisionDetection = useCallback((args) => {
  // Arrastando COLUNA: só colide com colunas.
  if (args.active.data.current?.type === "list") {
    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter((c) =>
        isListColSortId(String(c.id)),
      ),
    });
  }

  const cardContainers = args.droppableContainers.filter(
    (c) => !isListDropId(String(c.id)) && !isListColSortId(String(c.id)),
  );
  const listContainers = args.droppableContainers.filter((c) =>
    isListDropId(String(c.id)),
  );

  // Teclado: não há ponteiro, pointerWithin devolveria vazio.
  if (!args.pointerCoordinates) {
    return closestCenter({
      ...args,
      droppableContainers: [...cardContainers, ...listContainers],
    });
  }

  // 1) Cartão sob o ponteiro ganha sempre — métrica única do começo ao fim.
  const onCard = pointerWithin({ ...args, droppableContainers: cardContainers });
  if (onCard.length > 0) {
    lastOverId.current = onCard[0].id;
    return onCard;
  }

  // 2) Dentro da coluna, mas não sobre um cartão (padding lateral, espaçador de fim).
  const onList = pointerWithin({ ...args, droppableContainers: listContainers });
  if (onList.length > 0) {
    const listId = parseListDropId(String(onList[0].id));
    const cardIds = listId
      ? (cardsByListRef.current.get(listId) || []).map((c) => c.id)
      : [];
    const nearest = nearestCardByPointerY(args, cardIds);
    if (nearest) {
      lastOverId.current = nearest.id;
      return [nearest];
    }
    lastOverId.current = onList[0].id;
    return onList;
  }

  // 3) Fora de tudo (autoscroll horizontal): segura o último alvo válido.
  const fallback = rectIntersection(args);
  if (fallback.length > 0) {
    lastOverId.current = fallback[0].id;
    return fallback;
  }
  const keep = lastOverId.current
    ? args.droppableContainers.find((c) => c.id === lastOverId.current)
    : undefined;
  return keep ? [{ id: keep.id, data: { droppableContainer: keep, value: 0 } }] : [];
}, []);
```

Imports a ajustar em `BoardKanban.tsx`:

```diff
   getFirstCollision,
   pointerWithin,
   rectIntersection,
+  type Collision,
```

`getFirstCollision` e a função `isListId` deixam de ser usados aqui — remover se nada mais
chamar. `isListDropId` precisa entrar no import de `@/lib/board-dnd`.

Nota: as colisões devolvidas agora são objetos `Collision` de verdade (com
`data.droppableContainer`), não `[{ id }]` sintéticos. Com isso o `onDragEnd` pode confiar
em `over.data.current.type` e os quatro fallbacks do branch de lista
(linhas ~920–930) ficam desnecessários.

---

## 5. Tirar o `startTransition` do `onDragOver` e ler de um ref

`src/pages/BoardKanban.tsx` (~linha 902):

```diff
-    startTransition(() => {
-      setCards((prev) =>
-        prev.map((c) =>
-          c.id === activeId ? { ...c, list_id: overList, posicao } : c,
-        ),
-      );
-    });
+    const next = dragCardsRef.current.map((c) =>
+      c.id === activeId ? { ...c, list_id: overList, posicao } : c,
+    );
+    dragCardsRef.current = next;
+    setCards(next);
```

`startTransition` marca a reordenação otimista como **baixa prioridade**: o React pode
atrasá-la ou interrompê-la, enquanto a medição do dnd-kit roda na hora. O próximo
`dragover` então lê `cards` do closure antigo, recalcula contra a ordem velha e devolve o
cartão — é o "vai e volta".

O `dragCardsRef` elimina a staleness de closure de vez (dois `dragover` no mesmo frame
veriam o mesmo `cards` antigo). Declarar junto dos outros refs (~linha 219):

```tsx
/** Cópia viva dos cards durante o arrasto — imune a closure velho entre dragovers. */
const dragCardsRef = useRef<Card[]>([]);
```

Preencher no `onDragStart`, dentro do `if (card) { ... }`:

```diff
       dragOriginRef.current = { cardId: card.id, listId: card.list_id, posicao: card.posicao };
+      dragCardsRef.current = cards;
       dragSnapshotRef.current = {
```

E trocar, no `onDragOver` e no `onDragEnd`, todo `cards.filter(...)` / `cards.find(...)`
por `dragCardsRef.current.filter(...)` / `.find(...)`.

Remover `startTransition` do import da linha 1 se não for usado em outro lugar do arquivo.

---

## 6. `onDragEnd` tem de concordar com o preview

O `onDragEnd` recalcula `siblings` + `insertAt` do zero a partir do `over` cru. Como o
`onDragOver` já moveu o cartão no estado, as duas contas podem divergir em 1 — daí o
"solta e vai pra outro lugar".

Com o item 5 aplicado (mesmo `dragCardsRef`) e o item 3 (mesmo `resolveInsertAt`), as duas
passam a usar a mesma entrada e o mesmo critério. Para fechar, no `onDragEnd` use o
`over.rect` em vez do `pointerY` (já no diff do item 3) e limpe o ref no fim:

```diff
     if (error) {
       toast.error(error.message);
       void boardQuery.refetch();
     } else {
+      dragCardsRef.current = [];
       void sincronizarDemandaDoCard(activeId);
```

Também em `onDragCancel` e em `restoreDragSnapshot`: `dragCardsRef.current = []`.

---

## 7. `CSS.Translate` em vez de `CSS.Transform`

`CSS.Transform.toString()` emite `translate3d(...) scaleX(..) scaleY(..)`. Em lista
vertical com cartões de alturas diferentes o dnd-kit devolve escala, e os cartões
**esticam e achatam** durante o sort. Para sortable usa-se `CSS.Translate`.

`src/components/kanban/SortableCard.tsx` (~linha 215):

```diff
       style={{
-        transform: isDragging ? undefined : CSS.Transform.toString(transform),
+        transform: isDragging ? undefined : CSS.Translate.toString(transform),
         transition: isDragging ? undefined : transition,
-        touchAction: "manipulation",
+        // dnd-kit exige none no draggable: com manipulation o browser disputa o gesto.
+        touchAction: "none",
       }}
```

`src/components/kanban/ListColumn.tsx` (~linha 180, no `tintStyle`):

```diff
-    transform: CSS.Transform.toString(transform),
+    transform: CSS.Translate.toString(transform),
```

---

## 8. Zona de append no fim da coluna

`src/components/kanban/ListColumn.tsx` (~linha 380). O droppable é o container de scroll;
numa coluna cheia os cartões ocupam tudo e não sobra área vazia para soltar no fim.
Adicionar um espaçador logo após o `</SortableContext>`, **dentro** do container:

```diff
         </SortableContext>
+        {/* Zona de drop para anexar no fim mesmo com a coluna cheia. */}
+        <div aria-hidden className="min-h-[40px] shrink-0" />
       </div>
```

---

## 9. Overlay do tamanho do cartão

Coluna = `w-[276px]`, área de cartões com `px-[7px]` → cartão real = **262px**. O overlay
está 14px mais largo e com `scale-[1.03]` em cima, o que escancara o descolamento.

`src/pages/BoardKanban.tsx` (~linha 2091):

```diff
-                    className="w-[276px] rotate-2 scale-[1.03] cursor-grabbing pointer-events-none shadow-lg border-primary/40"
+                    className="w-[262px] rotate-1 cursor-grabbing pointer-events-none shadow-xl border-primary/40"
```

---

## 10. Empate de `posicao`: desempate na query e rebalanceamento

`posicao` é `numeric` no Postgres mas `number` (float64) no JS. `midPosition` faz
`(before + after) / 2` a cada drop: o gap começa em 1000 e cai pela metade sempre que se
solta um cartão entre os mesmos dois vizinhos. Depois de ~50 arrastes dá empate exato.
Com empate, o comparador devolve 0, e a ordem passa a vir da query — que não tem
desempate, e no Postgres isso é indefinido. Resultado: cartões trocam de lugar sozinhos
depois de um reload.

**a) desempate na query** — `src/services/kanbanService.ts`, em `buscarBoardBundle`
(~linha 394):

```diff
       .order("posicao", { ascending: true }),
+      .order("created_at", { ascending: true }),
```

(aplicar nos `cards`; vale também para `board_lists`.)

**b) desempate no comparador** — `src/pages/BoardKanban.tsx`, em `cardsByList`
(~linha 592), e nos `sort` de `onDragOver`/`onDragEnd`:

```tsx
const byPosicao = (listId: string, prefs: BoardViewPrefs) => (a: Card, b: Card) => {
  const d =
    posicaoNaLista(a.id, a.posicao, listId, prefs) -
    posicaoNaLista(b.id, b.posicao, listId, prefs);
  if (d !== 0) return d;
  const t = (a.created_at || "").localeCompare(b.created_at || "");
  return t !== 0 ? t : a.id.localeCompare(b.id);
};
```

**c) rebalancear quando o gap fica pequeno** — novo service em `kanbanService.ts`:

```tsx
/** Renumera uma lista em 1000, 2000, 3000… para zerar a perda de precisão. */
export async function reordenarCards(updates: { id: string; posicao: number }[]) {
  const results = await Promise.all(
    updates.map((u) =>
      supabase.from("cards").update({ posicao: u.posicao }).eq("id", u.id),
    ),
  );
  const firstErr = results.find((r) => r.error)?.error;
  return { error: firstErr ?? null };
}
```

E no `onDragEnd`, depois do `atualizarPosicaoCard` dar certo: se
`before != null && after != null && after - before < 0.5`, renumerar a lista de destino
(`[...siblings-com-o-ativo].map((c, i) => ({ id: c.id, posicao: (i + 1) * 1000 }))`),
aplicar no estado e chamar `reordenarCards`.

---

## 11. Não deixar refetch sobrescrever o arrasto

`NotificationsBell.tsx:440` faz `invalidateQueries({ queryKey: ["board-bundle"] })`. Se
cair durante um arrasto, o `useEffect` que sincroniza `boardQuery.data` roda
`setCards(bundle.cards)` e o cartão volta para a posição antiga no meio do movimento.

`src/pages/BoardKanban.tsx` — novos refs:

```tsx
const draggingRef = useRef(false);
const bundleDuringDragRef = useRef(false);
```

Guarda no effect de sincronização (~linha 392):

```diff
   useEffect(() => {
     if (!boardQuery.data) return;
+    // Durante o arrasto o estado local é a verdade; marca para revalidar no fim.
+    if (draggingRef.current) {
+      bundleDuringDragRef.current = true;
+      return;
+    }
     const bundle = boardQuery.data;
```

`draggingRef.current = true` no `onDragStart`; `false` no `onDragEnd` e no
`onDragCancel`. No fim do `onDragEnd`, se `bundleDuringDragRef.current`, zerar e
`void queryClient.invalidateQueries({ queryKey: ["board-bundle", boardId] })` — refaz a
busca **depois** do write, em vez de aplicar um bundle anterior ao drop.

---

## Ordem sugerida de aplicação

1. Itens **1, 2, 3, 4** — resolvem o encaixe errado. Testar aqui já dá a diferença maior.
2. Itens **5, 6** — resolvem o cartão indo e voltando.
3. Itens **7, 8, 9** — acabamento visual e toque.
4. Itens **10, 11** — consistência de ordem e corrida com refetch.

Nada aqui exige SQL novo, exceto o `.order("created_at")` do item 10a, que é mudança de
query no cliente.

## Checklist de QA manual

- [ ] Descer um cartão uma posição dentro da mesma coluna (o bug #3 impedia).
- [ ] Soltar no **fim** de uma coluna cheia, sem área vazia visível.
- [ ] Mover entre colunas com cartões de alturas bem diferentes (com etiqueta, prazo,
      membros, capa) — o buraco tem a altura do cartão arrastado.
- [ ] Arrastar segurando a borda lateral da coluna (padding de 7px) — não deve pular pro fim.
- [ ] Arrastar com o ponteiro no meio vertical de uma coluna alta e com scroll.
- [ ] Mover para coluna "Concluído" → `completed_at` preenchido; sair dela → limpo.
- [ ] Soltar numa coluna pessoal (`personal:`) → cartão fica na etapa oficial no Supabase.
- [ ] Reordenar colunas (grip do cabeçalho) continua funcionando.
- [ ] Teclado: `Tab` até um cartão, `Espaço`, setas, `Espaço` (fallback `closestCenter`).
- [ ] Toque (celular): long-press 150ms inicia o drag; scroll vertical da coluna segue livre.
- [ ] F5 depois de ~10 arrastes no mesmo par de vizinhos → ordem estável.
- [ ] Arrastar e, no meio, aceitar uma notificação de ajuda no sininho → cartão não pula.
