import { Atualizado, Indisponivel, Tabela } from "@/components/painel/pecas";
import { INICIO_MOTIVOS, motivoDaPassagem, type MotivosDaVolta } from "@/lib/domain/painel/motivosDaVolta";
import { dataCurta } from "@/lib/domain/painel/periodo";
import type { DadosProcessos } from "@/lib/domain/painel/processos";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { Secao } from "./pecas";

/** Por que o processo voltou à Divisão, passagem por passagem (etiquetas "Motivo/…" na remessa). */
export function VoltasDoProcesso({ processo, passagens, motivos }: {
  processo: string;
  passagens: Fonte<DadosProcessos>;
  motivos: Fonte<{ motivos: MotivosDaVolta; atualizadoEm: string | null }>;
}) {
  if (passagens.estado !== "ok") return <Indisponivel oque="Passagens do processo" fonte={passagens} />;
  if (motivos.estado !== "ok") return <Indisponivel oque="Motivos das voltas" fonte={motivos} />;
  const linhas = passagens.passagens
    .filter((p) => p.processo === processo)
    .map((p) => ({ p, motivo: motivoDaPassagem(p, motivos.motivos) }))
    .filter((x) => x.motivo)
    .reverse();
  return (
    <Secao titulo="Por que voltou à Divisão" explica={`Pela etiqueta “Motivo” da remessa; volta sem etiqueta aparece desde ${dataCurta(INICIO_MOTIVOS)}.`}>
      {linhas.length ? (
        <Tabela
          colunas={["Chegou em", "Passagem", "Motivo"]}
          linhas={linhas.map(({ p, motivo }) => [`${dataCurta(p.data)}${p.hora ? ` ${p.hora}` : ""}`, `${p.ordem}ª`, motivo])}
        />
      ) : <p className="text-sm text-muted-foreground">Nenhum motivo registrado.</p>}
      <Atualizado em={motivos.atualizadoEm} />
    </Secao>
  );
}
