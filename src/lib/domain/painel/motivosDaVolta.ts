/**
 * Por que o processo voltou à Divisão: etiquetas "Motivo/…" postas à mão na remessa (aba "Remessas_Motivos", gravada
 * por `scripts/apps-script/remessasFinalizadas.gs`). Devolução = 4ª passagem em diante; "Regular" é a volta esperada.
 */
import { voltou, type Passagem } from "./processos";

/** Voltas anteriores sem etiqueta não são cobradas: o uso começou junto com os usuários. */
export const INICIO_MOTIVOS = "2026-11-16";
export const MOTIVO_REGULAR = "Regular";
export const SEM_MOTIVO = "Sem motivo etiquetado";

/** id do e-mail da remessa → motivos etiquetados. */
export type MotivosDaVolta = Map<string, string[]>;

export function lerMotivosDaVolta(linhas: string[][]): { ok: true; motivos: MotivosDaVolta } | { ok: false; motivo: string } {
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const iId = cab.indexOf("ID do E-mail");
  const iMotivos = cab.indexOf("Motivos");
  if (iId === -1 || iMotivos === -1) return { ok: false, motivo: "Aba “Remessas_Motivos”: faltam as colunas esperadas." };
  const motivos: MotivosDaVolta = new Map();
  for (const l of linhas.slice(1)) {
    const id = (l[iId] ?? "").trim();
    const lista = (l[iMotivos] ?? "").split(";").map((n) => n.trim()).filter(Boolean);
    if (id && lista.length) motivos.set(id, lista);
  }
  return { ok: true, motivos };
}

type Chegada = Pick<Passagem, "data" | "idEmail" | "ordem">;

const etiquetados = (p: Chegada, motivos: MotivosDaVolta) => (p.idEmail && motivos.get(p.idEmail)) || [];

/** "" quando não há o que dizer: passagem sem etiqueta que não é volta, ou volta anterior ao uso. */
export function motivoDaPassagem(p: Chegada, motivos: MotivosDaVolta): string {
  const lista = etiquetados(p, motivos);
  if (lista.length) return lista.join(", ");
  return voltou(p) && p.data >= INICIO_MOTIVOS ? SEM_MOTIVO : "";
}

/** Só voltas (4ª passagem em diante). Com algum motivo além de "Regular", conta como volta com problema. */
export function resumirMotivosDaVolta(passagens: Chegada[], motivos: MotivosDaVolta) {
  const contagem = new Map<string, number>();
  const contar = (rotulo: string) => contagem.set(rotulo, (contagem.get(rotulo) ?? 0) + 1);
  let regulares = 0;
  let comProblema = 0;
  let sem = 0;
  for (const p of passagens.filter(voltou)) {
    const lista = etiquetados(p, motivos);
    if (lista.length) {
      lista.forEach(contar);
      if (lista.some((m) => m !== MOTIVO_REGULAR)) comProblema++;
      else regulares++;
    } else if (p.data >= INICIO_MOTIVOS) {
      sem++;
      contar(SEM_MOTIVO);
    }
  }
  return {
    regulares, comProblema, sem,
    porMotivo: [...contagem].map(([rotulo, valor]) => ({ rotulo, valor }))
      .sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo)),
  };
}
