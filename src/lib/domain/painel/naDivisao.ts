/**
 * Processos que estão na Divisão agora: a remessa mais recente de cada um ainda não tem a etiqueta "5. Finalizados"
 * (aba "Remessas_Finalizadas", gravada por `scripts/apps-script/remessasFinalizadas.gs`). Processo sem passagem nova
 * NÃO está parado: está tramitando em outro setor.
 */
import { diasUteisEntre, isoDeDataBr } from "./periodo";
import type { Passagem } from "./processos";

/** Antes disto a etiqueta não era usada: remessa sem ela não diz que o processo está na Divisão. */
export const INICIO_FINALIZADOS = "2026-08-01";

/** id do e-mail da remessa → "dd/mm/aaaa hh:mm" em que a etiqueta foi vista pela primeira vez ("" = não se sabe). */
export type Finalizadas = Map<string, string>;

export function lerFinalizadas(linhas: string[][]): { ok: true; finalizadas: Finalizadas } | { ok: false; motivo: string } {
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const iId = cab.indexOf("ID do E-mail");
  const iEm = cab.indexOf("Finalizada vista em");
  if (iId === -1 || iEm === -1) return { ok: false, motivo: "Aba “Remessas_Finalizadas”: faltam as colunas esperadas." };
  const finalizadas: Finalizadas = new Map();
  for (const l of linhas.slice(1)) {
    const id = (l[iId] ?? "").trim();
    if (id) finalizadas.set(id, (l[iEm] ?? "").trim());
  }
  // Sem nenhuma, todo processo desde agosto apareceria como "na Divisão": é leitura incompleta, não um fato.
  if (finalizadas.size === 0) return { ok: false, motivo: "A aba “Remessas_Finalizadas” está vazia. Rode o script na planilha." };
  return { ok: true, finalizadas };
}

export interface ProcessoNaDivisao extends Passagem {
  /** Dias úteis desde a remessa (0 = chegou hoje). */
  dias: number;
}

/** Mais recentes primeiro. `passagens` já vem em ordem de chegada. */
export function naDivisao(passagens: Passagem[], finalizadas: Finalizadas, hoje: string): ProcessoNaDivisao[] {
  const ultimas = new Map<string, Passagem>();
  for (const p of passagens) ultimas.set(p.processo, p);
  return [...ultimas.values()]
    .filter((p) => p.data >= INICIO_FINALIZADOS && !(p.idEmail && finalizadas.has(p.idEmail)))
    .map((p) => ({ ...p, dias: diasUteisEntre(p.data, hoje) }))
    .sort((a, b) => b.data.localeCompare(a.data) || b.hora.localeCompare(a.hora) || a.processo.localeCompare(b.processo));
}

export interface PassagemFinalizada extends Passagem {
  /** "dd/mm/aaaa hh:mm" */
  finalizadaEm: string;
  dias: number;
}

const ordenavel = (c: string) => `${isoDeDataBr(c) ?? ""} ${c.slice(-5)}`;

/** Só as passagens em que se sabe quando a etiqueta foi posta, da mais recente para a mais antiga. */
export function finalizadasRecentes(passagens: Passagem[], finalizadas: Finalizadas): PassagemFinalizada[] {
  return passagens
    .flatMap((p) => {
      const em = p.idEmail ? finalizadas.get(p.idEmail) : undefined;
      const dia = em ? isoDeDataBr(em) : null;
      return em && dia ? [{ ...p, finalizadaEm: em, dias: diasUteisEntre(p.data, dia) }] : [];
    })
    .sort((a, b) => ordenavel(b.finalizadaEm).localeCompare(ordenavel(a.finalizadaEm)));
}
