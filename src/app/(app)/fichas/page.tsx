import { PageHeader } from "@/components/common/PageHeader";
import { DetalheDaFicha } from "@/components/fichas/DetalheDaFicha";
import { ListaDeFichas } from "@/components/fichas/ListaDeFichas";
import { VoltasDoProcesso } from "@/components/fichas/VoltasDoProcesso";
import { Indisponivel } from "@/components/painel/pecas";
import { requireAuth } from "@/lib/auth/rbac";
import { buscarFichas, chaveDigitada } from "@/lib/domain/painel/fichas";
import { hojeEmSp } from "@/lib/domain/painel/periodo";
import {
  carregarCotacoesDasFichas, carregarDetalhesDosRetornos, carregarFichas, carregarFornecedoresDasFichas, carregarMotivosDaVolta, carregarProcessos,
} from "@/lib/indicadores/painelDivisao";

type Parametros = { q?: string; processo?: string; cotacao?: string; situacao?: string };

export default async function FichasPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  await requireAuth();
  const p = await searchParams;
  const fichas = await carregarFichas();
  const cabecalho = (
    <PageHeader title="Ficha de Processos" description="Passagens pela Divisão e comunicação com fornecedores, por número de processo." />
  );
  if (fichas.estado !== "ok") {
    return <div className="space-y-4">{cabecalho}<Indisponivel oque="Fichas" fonte={fichas} /></div>;
  }

  const hoje = hojeEmSp(new Date());
  const texto = (p.q ?? "").trim();
  const pedido = chaveDigitada(p.processo ?? texto);
  const ficha = fichas.fichas.find((f) => f.processo === pedido);
  return (
    <div className="space-y-4">
      {cabecalho}
      {ficha ? (
        <DetalheDaFicha
          ficha={ficha}
          cotacoes={await carregarCotacoesDasFichas()}
          fornecedores={await carregarFornecedoresDasFichas()}
          cotacaoPedida={Number(p.cotacao) || null}
          situacao={p.situacao ?? null}
          voltas={
            <VoltasDoProcesso
              processo={ficha.processo}
              passagens={await carregarProcessos()}
              motivos={await carregarMotivosDaVolta()}
              detalhes={await carregarDetalhesDosRetornos()}
            />
          }
          hoje={hoje}
          atualizado={fichas.atualizadoEm}
        />
      ) : (
        <ListaDeFichas
          todas={fichas.fichas}
          encontradas={buscarFichas(fichas.fichas, p.processo ?? texto)}
          texto={p.processo ?? texto}
          hoje={hoje}
          atualizado={fichas.atualizadoEm}
        />
      )}
    </div>
  );
}
