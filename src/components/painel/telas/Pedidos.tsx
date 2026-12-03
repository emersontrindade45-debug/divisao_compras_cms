import { lerCarimbo, type Atualizado } from "@/lib/domain/painel/atualizacao";
import type { resumirMotivos } from "@/lib/domain/painel/motivos";
import type { ResumoPedidos } from "@/lib/domain/painel/pedidos";
import type { ResultadoOrcamentos } from "@/lib/indicadores/fornecedores";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { num, pct } from "../formato";
import { Barras, Deitadas } from "../graficos";
import { Delta, Grade, Indisponivel, Intro, Numero, Numeros, Vazio } from "../pecas";
import { Quadro } from "../Quadro";
import { AVISO_METODO, QuadroDesfechos, QuadroFunil } from "./compartilhado";

type Motivos = Fonte<{ resumo: ReturnType<typeof resumirMotivos> } & Atualizado>;

function QuadroMotivo({ titulo, explica, atualizado, total, oque, itens, mesesInteiros, cor }: {
  atualizado: string | null; titulo: string; explica: string; total: number; oque: string; itens: { rotulo: string; valor: number }[]; mesesInteiros: string | null; cor: number;
}) {
  return (
    <Quadro atualizado={atualizado} titulo={titulo} explica={mesesInteiros ? `Conta por mês: mostra ${mesesInteiros}` : explica}
      tabela={{ colunas: ["Motivo ou assunto", "E-mails"], linhas: itens.map((i) => [i.rotulo, i.valor]) }}>
      {total ? (
        <>
          <p className="text-sm"><b className="text-3xl font-bold tabular-nums">{num(total)}</b> {oque}</p>
          {itens.length ? <Deitadas dados={itens} cor={cor} /> : <p className="text-sm text-muted-foreground">Assunto ainda não identificado nestes e-mails.</p>}
        </>
      ) : <Vazio />}
    </Quadro>
  );
}

function QuadrosMotivos({ motivos }: { motivos: Motivos }) {
  if (motivos.estado !== "ok") return <div className="lg:col-span-2"><Indisponivel oque="Motivos e dúvidas" fonte={motivos} /></div>;
  const m = motivos.resumo;
  return (
    <>
      <QuadroMotivo atualizado={motivos.atualizadoEm} titulo="Por que os fornecedores recusam" explica="E-mails recebidos, um motivo por recusa" total={m.recusas} oque="e-mails de recusa" itens={m.motivos} mesesInteiros={m.mesesInteiros} cor={1} />
      <QuadroMotivo atualizado={motivos.atualizadoEm} titulo="Sobre o que os fornecedores perguntam" explica="E-mails recebidos, que podem ter mais de um assunto" total={m.duvidas} oque="e-mails com dúvida" itens={m.temas} mesesInteiros={m.mesesInteiros} cor={3} />
    </>
  );
}

export function TelaPedidos({ resumo: r, motivos, orcamentos, atualizado }: {
  resumo: ResumoPedidos; motivos: Motivos; orcamentos: ResultadoOrcamentos; atualizado: string | null;
}) {
  const { atual: a, anterior: b } = r;
  // comparação que cruza a mudança de método mostra a variação, sem dizer se melhorou
  const juizo = (bomSobe: boolean) => (r.mudouMetodo ? undefined : bomSobe);
  const anual = orcamentos.estado === "ok" ? orcamentos.anos.map((x) => ({ rotulo: String(x.ano), entregas: x.entregas })) : [];
  return (
    <>
      <Intro titulo="2 · Pedidos de orçamento aos fornecedores">
        <p>Um pedido = um fornecedor em um processo.</p>
        {r.mudouMetodo && <p>{AVISO_METODO}</p>}
      </Intro>
      <Numeros>
        <Numero atualizado={atualizado} titulo="Pedidos enviados" valor={num(a.total)} descricao="fornecedores consultados"><Delta atual={a.total} anterior={b?.total} /></Numero>
        <Numero atualizado={atualizado} titulo="Percentual com resposta" valor={pct(a.taxa)} descricao="dos pedidos que chegaram"><Delta atual={a.taxa} anterior={b?.taxa} bomSobe={juizo(true)} pontos /></Numero>
        <Numero atualizado={atualizado} titulo="Pedidos que trouxeram orçamento" valor={num(a.orcamentos)} descricao="fornecedor informou preço"><Delta atual={a.orcamentos} anterior={b?.orcamentos} bomSobe={juizo(true)} /></Numero>
        <Numero atualizado={atualizado} titulo="E-mails que não chegaram" valor={num(a.naoChegaram)} descricao="e-mails que voltaram"><Delta atual={a.naoChegaram} anterior={b?.naoChegaram} bomSobe={juizo(false)} /></Numero>
      </Numeros>
      <Grade>
        <QuadroFunil resumo={r} atualizado={atualizado} />
        <QuadroDesfechos resumo={r} atualizado={atualizado} />
        <Quadro atualizado={atualizado} titulo="Respostas recebidas ao longo do tempo" explica={`Pelo ${r.passo} do pedido`} largo
          tabela={{ colunas: ["Período", "Orçamento", "Recusa", "Dúvida"], linhas: r.serie.map((s) => [s.rotulo, s.orcamento, s.recusa, s.duvida]) }}>
          {a.responderam ? <Barras dados={r.serie} series={[{ campo: "orcamento", rotulo: "Orçamento", cor: 2 }, { campo: "recusa", rotulo: "Recusa", cor: 1 }, { campo: "duvida", rotulo: "Dúvida", cor: 3 }]} /> : <Vazio />}
        </Quadro>
        <QuadrosMotivos motivos={motivos} />
        <Quadro atualizado={orcamentos.estado === "ok" ? lerCarimbo([[orcamentos.situacao]]) : null} titulo="Orçamentos recebidos em cada ano" explica="Total anual · não muda com o filtro" largo>
          {orcamentos.estado === "ok"
            ? <Barras dados={anual} series={[{ campo: "entregas", rotulo: "Orçamentos entregues", cor: 2 }]} altura={220} />
            : <Indisponivel oque="Orçamentos por ano" fonte={orcamentos} />}
        </Quadro>
      </Grade>
    </>
  );
}
