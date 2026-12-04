/**
 * Com quem está cada remessa: as etiquetas das pessoas, postas à mão na remessa que chega (aba "Remessas_Usuarios",
 * gravada por `scripts/apps-script/remessasFinalizadas.gs`). Vale para remessas chegadas desde 01/12/2026.
 */

export const INICIO_USUARIOS = "2026-12-01";
/** Analistas fazem ETP, TR e Edital; com os demais, o processo veio para ajuste ou correção. */
const ANALISTAS = ["Mari", "Lisandro", "Analistas"];
export const EQUIPE_DE_AJUSTE = ["Hélia", "Douglas", "Emerson"];

export const MOTIVO_ANALISE = "ETP, TR e Edital";
export const MOTIVO_AJUSTE = "Ajuste ou correção";
export const SEM_USUARIO = "Sem usuário etiquetado";

/** id do e-mail da remessa → nomes das pessoas etiquetadas. */
export type Usuarios = Map<string, string[]>;

export function lerUsuarios(linhas: string[][]): { ok: true; usuarios: Usuarios } | { ok: false; motivo: string } {
  const cab = (linhas[0] ?? []).map((c) => c.trim());
  const iId = cab.indexOf("ID do E-mail");
  const iNomes = cab.indexOf("Usuários");
  if (iId === -1 || iNomes === -1) return { ok: false, motivo: "Aba “Remessas_Usuarios”: faltam as colunas esperadas." };
  const usuarios: Usuarios = new Map();
  for (const l of linhas.slice(1)) {
    const id = (l[iId] ?? "").trim();
    const nomes = (l[iNomes] ?? "").split(";").map((n) => n.trim()).filter(Boolean);
    if (id && nomes.length) usuarios.set(id, nomes);
  }
  return { ok: true, usuarios };
}

export interface Atribuicao {
  nomes: string[];
  analise: boolean;
  ajuste: boolean;
  motivo: string;
}

/** null = remessa anterior ao início do uso: não se afirma nada sobre ela. */
export function atribuicao(p: { data: string; idEmail: string | null }, usuarios: Usuarios): Atribuicao | null {
  if (p.data < INICIO_USUARIOS) return null;
  const nomes = (p.idEmail && usuarios.get(p.idEmail)) || [];
  const analise = nomes.some((n) => ANALISTAS.includes(n));
  const ajuste = nomes.some((n) => EQUIPE_DE_AJUSTE.includes(n));
  const motivo = [ajuste && MOTIVO_AJUSTE, analise && MOTIVO_ANALISE].filter(Boolean).join(" + ") || SEM_USUARIO;
  return { nomes, analise, ajuste, motivo };
}

/** Contagens das remessas desde o início; processo com duas pessoas conta para cada uma. */
export function resumirUsuarios(passagens: { data: string; idEmail: string | null }[], usuarios: Usuarios) {
  const todas = passagens.map((p) => atribuicao(p, usuarios)).filter((a): a is Atribuicao => a !== null);
  const porNome = new Map<string, number>();
  for (const a of todas) for (const n of a.nomes.length ? a.nomes : [SEM_USUARIO]) porNome.set(n, (porNome.get(n) ?? 0) + 1);
  return {
    consideradas: todas.length,
    analise: todas.filter((a) => a.analise).length,
    ajuste: todas.filter((a) => a.ajuste).length,
    sem: todas.filter((a) => !a.nomes.length).length,
    porNome: [...porNome].map(([rotulo, valor]) => ({ rotulo, valor }))
      .sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo)),
  };
}
