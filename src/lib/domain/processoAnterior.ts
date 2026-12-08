/**
 * Quando um processo volta e a pesquisa recomeça do zero, o registro antigo é guardado com um
 * sufixo no número ("05515/2026 (anterior 1)") e o novo fica com o número original. Nada é apagado
 * (rastreabilidade). O sufixo também tira o antigo da ligação de e-mails: `lerNumeroProcesso` não o
 * reconhece, então as respostas novas caem no processo novo.
 */
const SUFIXO = / \(anterior \d+\)$/;

export function ehProcessoAnterior(numero: string): boolean {
  return SUFIXO.test(numero);
}

export function prefixoDosAnteriores(numero: string): string {
  return `${numero} (anterior `;
}

export function numeroDoAnterior(numero: string, jaGuardados: number): string {
  return `${prefixoDosAnteriores(numero)}${jaGuardados + 1})`;
}
