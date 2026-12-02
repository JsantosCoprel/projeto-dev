/** Configurações do portal (chave → valor JSON). */
import { supabase } from "@/integrations/supabase/client";

export const DOD_PADRAO = [
  "Testado em homologação",
  "Code review aprovado",
  "Documentação atualizada (README / Padrões / Decisões)",
  "Área de negócio validou a entrega",
  "Treinamento ou comunicado feito aos usuários",
  "Deploy em produção com plano de rollback",
];

export type ConfigPortal = {
  dod_padrao: string[];
  github_token: string | null;
  prefixo_codigo: string;
  email_status: string | null;
};

const PADRAO: ConfigPortal = {
  dod_padrao: DOD_PADRAO,
  github_token: null,
  prefixo_codigo: "DEV",
  email_status: null,
};

export async function lerConfig(): Promise<ConfigPortal> {
  const { data } = await supabase.from("config").select("chave, valor");
  const out: ConfigPortal = { ...PADRAO };
  for (const r of (data ?? []) as { chave: keyof ConfigPortal; valor: never }[]) {
    if (r.chave in out) out[r.chave] = r.valor;
  }
  return out;
}

export async function salvarConfig<K extends keyof ConfigPortal>(chave: K, valor: ConfigPortal[K]) {
  const { error } = await supabase.from("config").upsert({ chave, valor }, { onConflict: "chave" });
  if (error) throw error;
}
