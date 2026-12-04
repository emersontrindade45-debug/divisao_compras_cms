import { Atualizado, Indisponivel, Tabela } from "@/components/painel/pecas";
import type { DetalhesDosRetornos } from "@/lib/domain/painel/detalhesDoRetorno";
import { INICIO_MOTIVOS, motivoDaPassagem, type MotivosDaVolta } from "@/lib/domain/painel/motivosDaVolta";
import { dataCurta } from "@/lib/domain/painel/periodo";
import type { DadosProcessos } from "@/lib/domain/painel/processos";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { Secao } from "./pecas";

/** Por que o processo voltou à Divisão, passagem por passagem (etiquetas "Motivo/…" na remessa). */
export function VoltasDoProcesso({ processo, passagens, motivos, detalhes }: {
  processo: string;
  passagens: Fonte<DadosProcessos>;
  motivos: Fonte<{ motivos: MotivosDaVolta; atualizadoEm: string | null }>;
  detalhes: Fonte<{ detalhes: DetalhesDosRetornos }>;
}) {
  if (passagens.estado !== "ok") return <Indisponivel oque="Passagens do processo" fonte={passagens} />;
  if (motivos.estado !== "ok") return <Indisponivel oque="Motivos das voltas" fonte={motivos} />;
  const linhas = passagens.passagens
    .filter((p) => p.processo === processo)
    .map((p) => ({
      p,
      motivo: motivoDaPassagem(p, motivos.motivos),
      // Sem a aba de detalhamento os motivos continuam valendo; o aviso aparece abaixo da tabela.
      anotado: detalhes.estado === "ok" && p.idEmail ? detalhes.detalhes.get(p.idEmail) : undefined,
    }))
    .filter((x) => x.motivo || x.anotado)
    .reverse();
  return (
    <Secao titulo="Por que voltou à Divisão" explica={`Motivo pela etiqueta da remessa e detalhamento escrito na aba “Retornos_Detalhe”; volta sem etiqueta aparece desde ${dataCurta(INICIO_MOTIVOS)}.`}>
      {linhas.length ? (
        <Tabela
          colunas={["Chegou em", "Passagem", "Motivo", "Detalhamento", "Quem anotou"]}
          linhas={linhas.map(({ p, motivo, anotado }) => [
            `${dataCurta(p.data)}${p.hora ? ` ${p.hora}` : ""}`,
            `${p.ordem}ª`,
            motivo,
            <span key="detalhe" className="block min-w-64 max-w-xl whitespace-pre-wrap break-words">{anotado?.detalhe ?? ""}</span>,
            anotado?.quem ?? "",
          ])}
        />
      ) : <p className="text-sm text-muted-foreground">Nenhum motivo registrado.</p>}
      {detalhes.estado !== "ok" && <Indisponivel oque="Detalhamento das voltas" fonte={detalhes} />}
      <Atualizado em={motivos.atualizadoEm} />
    </Secao>
  );
}
