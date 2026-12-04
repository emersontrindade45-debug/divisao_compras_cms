import Link from "next/link";
import { type Atualizado as ComCarimbo } from "@/lib/domain/painel/atualizacao";
import type { ResumoLicitacoes } from "@/lib/domain/painel/licitacoes";
import type { ResumoPedidos } from "@/lib/domain/painel/pedidos";
import { voltou, type ResumoProcessos } from "@/lib/domain/painel/processos";
import type { ProcessoNaDivisao } from "@/lib/domain/painel/naDivisao";
import type { EstadoPeriodo } from "@/lib/domain/painel/periodo";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { num, pct } from "../formato";
import { Areas } from "../graficos";
import { Atualizado, Delta, Grade, Indisponivel, Intro } from "../pecas";
import { Quadro } from "../Quadro";
import { endereco, type Aba } from "../rotas";
import { AVISO_METODO, QuadroDesfechos, QuadroFunil } from "./compartilhado";

function Etapa({ href, passo, valor, oque, extras, ver, atualizado, children }: {
  atualizado: string | null; href: string; passo: string; valor: string; oque: string; extras: [string, string][]; ver: string;
  children?: React.ReactNode;
}) {
  return (
    <Link href={href} className="flex flex-col items-start gap-0.5 rounded-lg border border-t-4 border-t-primary bg-card px-4 py-3 hover:border-primary">
      <span className="text-sm font-semibold">{passo}</span>
      <b className="text-6xl font-bold tabular-nums">{valor}</b>
      <span className="text-sm">{oque}</span>
      {extras.map(([n, r]) => (
        <span key={r} className="flex items-baseline gap-1.5 text-[13px] text-muted-foreground">
          <strong className="text-xl font-bold text-foreground tabular-nums">{n}</strong> {r}
        </span>
      ))}
      {children}
      <span className="mt-auto pt-2 text-[13px] font-semibold text-primary">{ver} →</span>
      <Atualizado em={atualizado} />
    </Link>
  );
}

export function TelaResumo({ estado, processos, pedidos, licitacoes, divisao }: {
  estado: EstadoPeriodo;
  processos: Fonte<{ resumo: ResumoProcessos } & ComCarimbo>;
  pedidos: Fonte<{ resumo: ResumoPedidos } & ComCarimbo>;
  licitacoes: Fonte<{ resumo: ResumoLicitacoes } & ComCarimbo>;
  divisao: Fonte<{ lista: ProcessoNaDivisao[] } & ComCarimbo>;
}) {
  const ir = (aba: Aba) => endereco(aba, estado);
  const indisponivel = (passo: string, aba: Aba) => (
    <Etapa atualizado={null} href={ir(aba)} passo={passo} valor="–" oque="indisponível agora" extras={[]} ver="Ver o motivo" />
  );
  const em = (f: Fonte<ComCarimbo>) => (f.estado === "ok" ? f.atualizadoEm : null);
  const p = processos.estado === "ok" ? processos.resumo : null;
  const c = pedidos.estado === "ok" ? pedidos.resumo : null;
  const l = licitacoes.estado === "ok" ? licitacoes.resumo : null;
  const na = divisao.estado === "ok" ? divisao.lista : null;
  return (
    <>
      <Intro titulo="Como está a Divisão de Compras">
        <p>Clique em um quadro para ver detalhes.</p>
        {c?.mudouMetodo && <p>{AVISO_METODO}</p>}
      </Intro>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {p ? (
          <Etapa atualizado={em(processos)} href={ir("processos")} passo="1 · Processos que chegaram" valor={num(p.atual.processos)} oque="processos no período" extras={[[pct(p.atual.taxa), "voltaram"]]} ver="Ver os processos">
            <Delta atual={p.atual.processos} anterior={p.anterior?.processos} />
          </Etapa>
        ) : indisponivel("1 · Processos que chegaram", "processos")}
        {c ? (
          <Etapa atualizado={em(pedidos)} href={ir("pedidos")} passo="2 · Pedidos a fornecedores" valor={num(c.atual.total)} oque="pedidos de orçamento" extras={[[pct(c.atual.taxa), "responderam"], [num(c.atual.orcamentos), "orçamentos"]]} ver="Ver os fornecedores">
            <Delta atual={c.atual.total} anterior={c.anterior?.total} />
          </Etapa>
        ) : indisponivel("2 · Pedidos a fornecedores", "pedidos")}
        {l ? (
          <Etapa atualizado={em(licitacoes)} href={ir("licitacoes")} passo="3 · Licitações" valor={num(l.atual.novas)} oque="licitações novas" extras={[[num(l.atual.alteracoes), "alterações"], [num(l.atual.esclarecimentos), "dúvidas ou impugnações"]]} ver="Ver as licitações">
            <Delta atual={l.atual.novas} anterior={l.anterior?.novas} />
          </Etapa>
        ) : indisponivel("3 · Licitações", "licitacoes")}
        {na ? (
          <Etapa atualizado={em(divisao)} href={ir("agora")} passo="4 · Na Divisão agora" valor={num(na.length)} oque="processos não finalizados" extras={[[num(na.filter(voltou).length), "voltaram além do normal"]]} ver="Ver quais são">
            <span className="text-xs text-muted-foreground">Situação de hoje</span>
          </Etapa>
        ) : indisponivel("4 · Na Divisão agora", "agora")}
      </div>
      {processos.estado !== "ok" && <Indisponivel oque="Processos" fonte={processos} />}
      {pedidos.estado !== "ok" && <Indisponivel oque="Pedidos" fonte={pedidos} />}
      {divisao.estado !== "ok" && <Indisponivel oque="Processos na Divisão" fonte={divisao} />}
      {licitacoes.estado !== "ok" && <Indisponivel oque="Licitações" fonte={licitacoes} />}
      <Grade>
        {p && (
          <Quadro atualizado={em(processos)} titulo="Movimento de processos na Divisão" explica={`Passagens por ${p.passo}; laranja = voltas`} largo
            tabela={{ colunas: ["Período", "Todas as passagens", "Voltas além do normal"], linhas: p.serie.map((s) => [s.rotulo, s.passagens, s.voltas]) }}>
            <Areas dados={p.serie} series={[{ campo: "passagens", rotulo: "Todas as passagens", cor: 0 }, { campo: "voltas", rotulo: "Voltas além do normal", cor: 1 }]} />
          </Quadro>
        )}
        {c && <QuadroFunil resumo={c} atualizado={em(pedidos)} />}
        {c && <QuadroDesfechos resumo={c} atualizado={em(pedidos)} />}
      </Grade>
    </>
  );
}
