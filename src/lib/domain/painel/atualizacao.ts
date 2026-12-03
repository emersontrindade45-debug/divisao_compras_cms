/**
 * Hora em que o script que alimenta cada fonte rodou pela última vez, lida do carimbo "atualizado em …" que ele
 * grava na planilha. Não é a data do último registro: dia sem e-mail continua atualizado, script parado não.
 */
const CARIMBO = /atualizado em\D{0,3}(\d{1,2})\/(\d{1,2})\/(\d{4})\D{1,4}(\d{1,2}):(\d{2})/i;

export interface Atualizado {
  /** "03/12/2026 às 15:35"; null quando a planilha não informa. */
  atualizadoEm: string | null;
}

/** Procura o carimbo nas primeiras linhas da aba. */
export function lerCarimbo(linhas: string[][]): string | null {
  for (const linha of linhas.slice(0, 6)) {
    const x = CARIMBO.exec(linha.join(" "));
    if (x) {
      const [, dia, mes, ano, hora, minuto] = x;
      return `${dia!.padStart(2, "0")}/${mes!.padStart(2, "0")}/${ano} às ${hora!.padStart(2, "0")}:${minuto}`;
    }
  }
  return null;
}

const ordenavel = (c: string) => `${c.slice(6, 10)}${c.slice(3, 5)}${c.slice(0, 2)}${c.slice(-5)}`;

/** Número que depende de várias fontes vale pela mais atrasada; sem uma delas, não há o que afirmar. */
export function maisAntigo(...carimbos: (string | null)[]): string | null {
  if (carimbos.some((c) => c === null)) return null;
  return (carimbos as string[]).sort((a, b) => ordenavel(a).localeCompare(ordenavel(b)))[0] ?? null;
}
