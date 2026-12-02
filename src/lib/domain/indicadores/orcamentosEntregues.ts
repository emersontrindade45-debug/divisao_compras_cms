/**
 * Orçamentos entregues por ano, lidos da aba "Orçamentos" da planilha de métricas (escrita pelo
 * `orcamentosEntregues.gs`; padrão em docs/padrao-contagem-orcamentos.md). Puro: recebe as linhas lidas.
 *
 * Unidade: uma entrega por fornecedor × processo. NÃO é a mesma medida de "Por mês", que conta consultas
 * respondidas com orçamento.
 */
import { inteiro } from "@/lib/domain/indicadores/fornecedoresLevantamento";

export interface AnoOrcamentos {
  ano: number;
  emails: number;
  entregas: number;
  correcoes: number;
  entregasCorrigidas: number;
}

export type LeituraOrcamentos =
  | { ok: true; anos: AnoOrcamentos[]; situacao: string }
  | { ok: false; motivo: string };

const CABECALHO = [
  "Ano",
  "E-mails com orçamento",
  "Orçamentos entregues",
  "E-mails de correção ou reenvio",
  "Entregas que tiveram correção",
];

export function lerOrcamentosEntregues(linhas: string[][]): LeituraOrcamentos {
  const cab = linhas.findIndex((l) => CABECALHO.every((nome, i) => (l[i] ?? "").trim() === nome));
  if (cab === -1) return { ok: false, motivo: "Cabeçalho da aba “Orçamentos” não reconhecido." };
  const anos: AnoOrcamentos[] = [];
  for (const linha of linhas.slice(cab + 1)) {
    const ano = (linha[0] ?? "").trim();
    if (!/^\d{4}$/.test(ano)) break; // a tabela por ano acaba na primeira linha que não é ano
    const [emails, entregas, correcoes, entregasCorrigidas] = [1, 2, 3, 4].map((i) => inteiro(linha[i]));
    if (emails == null || entregas == null || correcoes == null || entregasCorrigidas == null)
      return { ok: false, motivo: `Linha de ${ano} com valor que não é número.` };
    if (entregas + correcoes !== emails)
      return { ok: false, motivo: `Em ${ano}, entregas + correções não somam os e-mails.` };
    anos.push({ ano: Number(ano), emails, entregas, correcoes, entregasCorrigidas });
  }
  if (anos.length === 0) return { ok: false, motivo: "A aba “Orçamentos” não tem nenhum ano." };
  // Título da aba: "ORÇAMENTOS ENTREGUES — atualizado em …"; diz de quando é o número.
  const situacao = (linhas[0]?.[0] ?? "").split("—")[1]?.trim() ?? "";
  return { ok: true, anos: anos.sort((a, b) => a.ano - b.ano), situacao };
}
