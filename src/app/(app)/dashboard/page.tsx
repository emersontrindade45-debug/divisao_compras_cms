import { AtualizacaoAutomatica } from "@/components/dashboard/AtualizacaoAutomatica";
import { BotaoImprimir } from "@/components/dashboard/BotaoImprimir";
import { Barra } from "@/components/painel/Barra";
import { NaPlataforma, type ParametrosDaPlataforma } from "@/components/painel/NaPlataforma";
import { Indisponivel } from "@/components/painel/pecas";
import { lerAba, type Aba } from "@/components/painel/rotas";
import { TelaAgora } from "@/components/painel/telas/Agora";
import { TelaLicitacoes } from "@/components/painel/telas/Licitacoes";
import { TelaPedidos } from "@/components/painel/telas/Pedidos";
import { TelaProcessos } from "@/components/painel/telas/Processos";
import { TelaResumo } from "@/components/painel/telas/Resumo";
import { requireAuth } from "@/lib/auth/rbac";
import { type Atualizado } from "@/lib/domain/painel/atualizacao";
import { finalizadasRecentes, naDivisao, type PassagemFinalizada, type ProcessoNaDivisao } from "@/lib/domain/painel/naDivisao";
import { resumirLicitacoes } from "@/lib/domain/painel/licitacoes";
import { resumirMotivosDaVolta } from "@/lib/domain/painel/motivosDaVolta";
import { resumirMotivos } from "@/lib/domain/painel/motivos";
import { resumirPedidos } from "@/lib/domain/painel/pedidos";
import { dentro, hojeEmSp, intervalo, lerEstado, type EstadoPeriodo, type Periodo } from "@/lib/domain/painel/periodo";
import { resumirProcessos } from "@/lib/domain/painel/processos";
import { carregarOrcamentos } from "@/lib/indicadores/fornecedores";
import {
  carregarFichas, carregarFinalizadas, carregarLicitacoes, carregarMotivos, carregarMotivosDaVolta, carregarPedidos, carregarProcessos, carregarUsuarios, type Fonte,
} from "@/lib/indicadores/painelDivisao";

type Parametros = ParametrosDaPlataforma & { aba?: string; periodo?: string; passo?: string; de?: string; ate?: string };

/** Calcula sobre a fonte lida; a falha de leitura passa adiante como está. */
function sobre<T extends Atualizado, R extends object>(fonte: Fonte<T>, calcular: (dados: T) => R): Fonte<R & Atualizado> {
  return fonte.estado === "ok" ? { ...calcular(fonte), atualizadoEm: fonte.atualizadoEm, estado: "ok" } : fonte;
}

/** Quem está na Divisão depende das remessas E da etiqueta: sem uma das duas não há o que afirmar. */
async function carregarDivisao(hoje: string): Promise<Fonte<{ lista: ProcessoNaDivisao[]; finalizadas: PassagemFinalizada[] } & Atualizado>> {
  const [processos, etiquetas] = await Promise.all([carregarProcessos(), carregarFinalizadas()]);
  if (processos.estado !== "ok") return processos;
  if (etiquetas.estado !== "ok") return etiquetas;
  return {
    estado: "ok",
    lista: naDivisao(processos.passagens, etiquetas.finalizadas, hoje),
    finalizadas: finalizadasRecentes(processos.passagens, etiquetas.finalizadas),
    // pedido do usuário: o horário mostrado é o da leitura das etiquetas (a cada 10 min)
    atualizadoEm: etiquetas.atualizadoEm,
  };
}

async function Tela({ aba, estado, periodo, hoje }: { aba: Aba; estado: EstadoPeriodo; periodo: Periodo; hoje: string }) {
  if (aba === "processos") {
    const [f, daVolta] = await Promise.all([carregarProcessos(), carregarMotivosDaVolta()]);
    if (f.estado !== "ok") return <Indisponivel oque="Processos" fonte={f} />;
    const noPeriodo = f.passagens.filter((p) => dentro(p.data, periodo));
    return (
      <TelaProcessos
        resumo={resumirProcessos(f, periodo)}
        motivos={sobre(daVolta, (d) => ({ resumo: resumirMotivosDaVolta(noPeriodo, d.motivos) }))}
        inicio={f.inicio} de={periodo.de} atualizado={f.atualizadoEm}
      />
    );
  }
  if (aba === "pedidos") {
    const [f, orcamentos, motivos] = await Promise.all([carregarPedidos(), carregarOrcamentos(), carregarMotivos()]);
    if (f.estado !== "ok") return <Indisponivel oque="Pedidos" fonte={f} />;
    return (
      <TelaPedidos
        resumo={resumirPedidos(f, periodo)}
        motivos={sobre(motivos, (d) => ({ resumo: resumirMotivos(d, periodo, hoje) }))}
        orcamentos={orcamentos}
        atualizado={f.atualizadoEm}
      />
    );
  }
  if (aba === "licitacoes") {
    const f = await carregarLicitacoes();
    if (f.estado !== "ok") return <Indisponivel oque="Licitações" fonte={f} />;
    return <TelaLicitacoes resumo={resumirLicitacoes(f, periodo)} inicio={f.inicio} de={periodo.de} atualizado={f.atualizadoEm} />;
  }
  if (aba === "agora") {
    const [divisao, fichas, usuarios, motivos] = await Promise.all([
      carregarDivisao(hoje), carregarFichas(), carregarUsuarios(), carregarMotivosDaVolta(),
    ]);
    return <TelaAgora hoje={hoje} divisao={divisao} fichas={fichas} usuarios={usuarios} motivos={motivos} />;
  }
  const [processos, pedidos, licitacoes, divisao] = await Promise.all([
    carregarProcessos(), carregarPedidos(), carregarLicitacoes(), carregarDivisao(hoje),
  ]);
  return (
    <TelaResumo
      estado={estado}
      processos={sobre(processos, (d) => ({ resumo: resumirProcessos(d, periodo) }))}
      pedidos={sobre(pedidos, (d) => ({ resumo: resumirPedidos(d, periodo) }))}
      licitacoes={sobre(licitacoes, (d) => ({ resumo: resumirLicitacoes(d, periodo) }))}
      divisao={divisao}
    />
  );
}

/** Painel da Divisão: as três etapas do fluxo e os processos que estão na Divisão. Filtro de período e tela ficam na URL. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const user = await requireAuth();
  const params = await searchParams;
  const hoje = hojeEmSp(new Date());
  const aba = lerAba(params.aba);
  const estado = lerEstado(params);
  const periodo = intervalo(estado, hoje);

  return (
    <div className="painel mx-auto w-full max-w-[1180px] space-y-4">
      <AtualizacaoAutomatica />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Painel da Divisão de Compras</h1>
          <p className="text-sm text-muted-foreground">Câmara Municipal de Santos</p>
        </div>
        <div className="print:hidden">
          <BotaoImprimir />
        </div>
      </div>
      <Barra aba={aba} estado={estado} periodo={periodo} hoje={hoje} />
      <Tela aba={aba} estado={estado} periodo={periodo} hoje={hoje} />
      {aba === "agora" && <NaPlataforma user={user} params={params} />}
    </div>
  );
}
