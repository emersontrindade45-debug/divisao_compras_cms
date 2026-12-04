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
