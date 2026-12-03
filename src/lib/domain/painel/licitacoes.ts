/**
 * Licitações: "Hist_Licitacoes" (até 26/11/2026 12:42) mais "Auto_Licitacoes" (depois). A licitação é modalidade +
 * número; a linha de classe "Aviso" é o nascimento dela. As demais linhas são comunicações.
 */
import {
  baldes, contar, dentro, isoDeDataBr, porDia, temAnterior,
  type Faixa, type Periodo,
} from "./periodo";

export const MODALIDADES = ["Pregão", "Dispensa Eletrônica", "Concorrência", "Credenciamento"] as const;

export const COMUNICACOES = [
  { id: "alteracoes", classe: "Alteração", rotulo: "Alterações" },
  { id: "respostas", classe: "Resposta", rotulo: "Respostas aos avisos" },
  { id: "esclarecimentos", classe: "Esclarecimento", rotulo: "Dúvidas e impugnações" },
  { id: "outras", classe: "Outra comunicação", rotulo: "Outras comunicações" },
] as const;

export interface EmailDeLicitacao {
  data: string;
  classe: string;
  modalidade: string;
  /** "Pregão 30/2026"; null quando o e-mail não traz modalidade e número. */
  identificador: string | null;
}

export interface DadosLicitacoes {
  emails: EmailDeLicitacao[];
  inicio: string | null;
  descartadas: number;
}

const CLASSES = new Set<string>(["Aviso", ...COMUNICACOES.map((c) => c.classe)]);

export function juntarLicitacoes(
  historico: string[][],
  diaria: string[][],
): ({ ok: true } & DadosLicitacoes) | { ok: false; motivo: string } {
  const emails: EmailDeLicitacao[] = [];
  const vistos = new Set<string>();
  let descartadas = 0;
  for (const [aba, linhas] of [["Hist_Licitacoes", historico], ["Auto_Licitacoes", diaria]] as const) {
    const cab = (linhas[0] ?? []).map((c) => c.trim());
    const [iData, iClasse, iMod, iNum] = ["data", "classe", "modalidade", "número"].map((n) => cab.indexOf(n));
    const iId = cab.indexOf("mensagemId");
    if ([iData, iClasse, iMod, iNum].includes(-1) || (aba === "Auto_Licitacoes" && iId === -1)) {
      return { ok: false, motivo: `Aba “${aba}”: cabeçalho não reconhecido.` };
    }
    for (const l of linhas.slice(1)) {
      if (l.every((c) => c.trim() === "")) continue;
      const id = iId === -1 ? "" : (l[iId] ?? "").trim();
      if (id && vistos.has(id)) continue;
      if (id) vistos.add(id);
      const data = isoDeDataBr(l[iData!] ?? "");
      const classe = (l[iClasse!] ?? "").trim();
      if (!data || !CLASSES.has(classe)) {
        descartadas++;
        continue;
      }
      const modalidade = (l[iMod!] ?? "").trim();
      const numero = (l[iNum!] ?? "").trim();
      emails.push({ data, classe, modalidade, identificador: modalidade && numero ? `${modalidade} ${numero}` : null });
    }
  }
  emails.sort((a, b) => a.data.localeCompare(b.data));
  return { ok: true, emails, inicio: emails[0]?.data ?? null, descartadas };
}

/** O primeiro "Aviso" de cada identificador. */
function nascimentos(emails: EmailDeLicitacao[]): EmailDeLicitacao[] {
  const vistos = new Set<string>();
  return emails.filter((e) => {
    if (e.classe !== "Aviso" || !e.identificador || vistos.has(e.identificador)) return false;
    vistos.add(e.identificador);
    return true;
  });
}

export function resumirLicitacoes(dados: DadosLicitacoes, periodo: Periodo) {
  const novas = nascimentos(dados.emails);
  const totais = (f: Faixa) => {
    const l = dados.emails.filter((e) => dentro(e.data, f));
    const n = (classe: string) => l.filter((e) => e.classe === classe).length;
    return {
      novas: novas.filter((e) => dentro(e.data, f)).length,
      alteracoes: n("Alteração"), respostas: n("Resposta"), esclarecimentos: n("Esclarecimento"),
      outras: n("Outra comunicação"),
    };
  };
  const doPeriodo = novas.filter((e) => dentro(e.data, periodo));
  const { passo, lista } = baldes(periodo.de, periodo.ate);
  const ano = periodo.ate.slice(0, 4);
  return {
    atual: totais(periodo),
    anterior: temAnterior(periodo, dados.inicio) ? totais(periodo.anterior!) : null,
    passo,
    serie: lista.map((f) => ({ rotulo: f.rotulo, ...totais(f) })),
    modalidades: MODALIDADES.map((m) => ({ rotulo: m, valor: doPeriodo.filter((e) => e.modalidade === m).length }))
      .filter((m) => m.valor > 0),
    maisMudaram: contar(
      dados.emails.filter((e) => e.classe === "Alteração" && dentro(e.data, periodo)),
      (e) => e.identificador,
    ).slice(0, 7),
    ano,
    calendario: porDia(dados.emails.map((e) => e.data), ano),
  };
}

export type ResumoLicitacoes = ReturnType<typeof resumirLicitacoes>;
