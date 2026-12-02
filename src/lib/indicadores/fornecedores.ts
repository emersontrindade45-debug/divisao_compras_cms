import "server-only";
import { lerAbaAutenticado } from "@/lib/sheets/googleAuth";
import { lerPorMes, type MesFornecedor } from "@/lib/domain/indicadores/fornecedoresLevantamento";
import { lerOrcamentosEntregues, type AnoOrcamentos } from "@/lib/domain/indicadores/orcamentosEntregues";
// Mesmo formato de id de planilha de `./demanda` (não importa de lá para não puxar o banco).
const FORMATO_ID = /^[A-Za-z0-9_-]{20,80}$/;

/**
 * Leitura das abas "Por mês" e "Orçamentos" da planilha de métricas (Gmail → planilha, M30.d) para o painel.
 * Só pela API autenticada (conta de serviço, leitora): sem reserva pública, porque a classificação não deve
 * depender de um endpoint que pode servir conteúdo obsoleto (§9.78). Falha de leitura NÃO vira zero: o painel
 * mostra "indisponível" com o motivo (§9.93). Cache de 5 minutos na instância; falha não entra no cache.
 */

const TTL_MS = 300_000;

/**
 * Aceita o que costuma ser colado na variável: só o id, o id entre aspas, ou a URL inteira da planilha
 * (`https://docs.google.com/spreadsheets/d/<id>/edit#gid=0`). Devolve o id ou null se nada parecer um.
 */
export function extrairIdDePlanilha(bruto: string): string | null {
  const limpo = bruto.trim().replace(/^["']+|["']+$/g, "").trim();
  const dentroDaUrl = /\/d\/([A-Za-z0-9_-]+)/.exec(limpo)?.[1];
  const id = dentroDaUrl ?? limpo;
  return FORMATO_ID.test(id) ? id : null;
}

type Falha = { estado: "nao_configurada" } | { estado: "indisponivel"; motivo: string };

export type ResultadoFornecedores =
  | Falha
  | { estado: "ok"; meses: MesFornecedor[]; inconsistentes: string[] };

export type ResultadoOrcamentos = Falha | { estado: "ok"; anos: AnoOrcamentos[]; situacao: string };

/** Um leitor por aba, cada um com o seu cache: a falha de uma não derruba a outra. */
function leitorDeAba<T extends { estado: "ok" }>(
  aba: string,
  interpretar: (linhas: string[][]) => T | Extract<Falha, { estado: "indisponivel" }>,
) {
  let cache: { id: string; em: number; valor: T } | null = null;
  let emAndamento: { id: string; promessa: Promise<T | Falha> } | null = null;

  async function ler(id: string): Promise<T | Falha> {
    let linhas: string[][];
    try {
      linhas = await lerAbaAutenticado(id, aba);
    } catch {
      return {
        estado: "indisponivel",
        motivo: `Sem acesso à aba “${aba}” da planilha de métricas (confira se ela existe e se foi compartilhada com a conta de serviço).`,
      };
    }
    return interpretar(linhas);
  }

  return async function carregar(): Promise<T | Falha> {
    const configurado = process.env.LEVANTAMENTO_GMAIL_PLANILHA_ID?.trim();
    if (!configurado) return { estado: "nao_configurada" };
    const id = extrairIdDePlanilha(configurado);
    if (!id)
      return {
        estado: "indisponivel",
        motivo:
          "O id da planilha de métricas (LEVANTAMENTO_GMAIL_PLANILHA_ID) não é válido: use só o trecho entre /d/ e /edit da URL da planilha.",
      };

    if (cache && cache.id === id && Date.now() - cache.em < TTL_MS) return cache.valor;
    if (emAndamento?.id === id) return emAndamento.promessa;
    const promessa = ler(id).then((r) => {
      if (r.estado === "ok") cache = { id, em: Date.now(), valor: r as T };
      return r;
    });
    emAndamento = { id, promessa };
    try {
      return await promessa;
    } finally {
      if (emAndamento?.promessa === promessa) emAndamento = null;
    }
  };
}

export const carregarFornecedores = leitorDeAba<Extract<ResultadoFornecedores, { estado: "ok" }>>("Por mês", (linhas) => {
  const r = lerPorMes(linhas);
  return r.ok
    ? { estado: "ok" as const, meses: r.meses, inconsistentes: r.inconsistentes }
    : { estado: "indisponivel" as const, motivo: r.motivo };
});

export const carregarOrcamentos = leitorDeAba<Extract<ResultadoOrcamentos, { estado: "ok" }>>("Orçamentos", (linhas) => {
  const r = lerOrcamentosEntregues(linhas);
  return r.ok
    ? { estado: "ok" as const, anos: r.anos, situacao: r.situacao }
    : { estado: "indisponivel" as const, motivo: r.motivo };
});
