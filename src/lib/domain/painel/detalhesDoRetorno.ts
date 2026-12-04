/**
 * Detalhamento do retorno escrito à mão pela Divisão na aba "Retornos_Detalhe" (linhas criadas por
 * `scripts/apps-script/remessasFinalizadas.gs`). Colunas achadas pelo nome.
 */

export interface DetalheDoRetorno {
  detalhe: string;
  quem: string;
}

/** id do e-mail da remessa → o que a equipe escreveu. */
export type DetalhesDosRetornos = Map<string, DetalheDoRetorno>;

export function lerDetalhesDosRetornos(
  linhas: string[][],
): { ok: true; detalhes: DetalhesDosRetornos } | { ok: false; motivo: string } {
  const cab = (linhas[0] ?? []).map((c) => (c ?? "").trim());
  const [iId, iDetalhe, iQuem] = ["ID do E-mail", "Detalhamento", "Quem anotou"].map((n) => cab.indexOf(n));
  if (iId === -1 || iDetalhe === -1 || iQuem === -1) {
    return { ok: false, motivo: "Aba “Retornos_Detalhe”: faltam as colunas esperadas." };
  }
  const detalhes: DetalhesDosRetornos = new Map();
  for (const l of linhas.slice(1)) {
    const id = (l[iId!] ?? "").trim();
    const detalhe = (l[iDetalhe!] ?? "").trim();
    const quem = (l[iQuem!] ?? "").trim();
    if (id && (detalhe || quem)) detalhes.set(id, { detalhe, quem });
  }
  return { ok: true, detalhes };
}
