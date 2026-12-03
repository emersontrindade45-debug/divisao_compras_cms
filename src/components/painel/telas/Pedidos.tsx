import type { ResumoPedidos } from "@/lib/domain/painel/pedidos";
import type { ResultadoOrcamentos } from "@/lib/indicadores/fornecedores";
import { num, pct } from "../formato";
import { Barras, Deitadas } from "../graficos";
import { Delta, Grade, Indisponivel, Intro, Numero, Numeros, Vazio } from "../pecas";
import { Quadro } from "../Quadro";
import { AVISO_METODO, QuadroDesfechos, QuadroFunil } from "./compartilhado";

export function TelaPedidos({ resumo: r, orcamentos }: { resumo: ResumoPedidos; orcamentos: ResultadoOrcamentos }) {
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
        <Numero titulo="Pedidos enviados" valor={num(a.total)} descricao="fornecedores consultados"><Delta atual={a.total} anterior={b?.total} /></Numero>
        <Numero titulo="Percentual com resposta" valor={pct(a.taxa)} descricao="dos pedidos que chegaram"><Delta atual={a.taxa} anterior={b?.taxa} bomSobe={juizo(true)} pontos /></Numero>
        <Numero titulo="Pedidos que trouxeram orçamento" valor={num(a.orcamentos)} descricao="fornecedor informou preço"><Delta atual={a.orcamentos} anterior={b?.orcamentos} bomSobe={juizo(true)} /></Numero>
        <Numero titulo="E-mails que não chegaram" valor={num(a.naoChegaram)} descricao="e-mails que voltaram"><Delta atual={a.naoChegaram} anterior={b?.naoChegaram} bomSobe={juizo(false)} /></Numero>
      </Numeros>
      <Grade>
        <QuadroFunil resumo={r} />
        <QuadroDesfechos resumo={r} />
        <Quadro titulo="Respostas recebidas ao longo do tempo" explica={`Pelo ${r.passo} do pedido`} largo
          tabela={{ colunas: ["Período", "Orçamento", "Recusa", "Dúvida"], linhas: r.serie.map((s) => [s.rotulo, s.orcamento, s.recusa, s.duvida]) }}>
          {a.responderam ? <Barras dados={r.serie} series={[{ campo: "orcamento", rotulo: "Orçamento", cor: 2 }, { campo: "recusa", rotulo: "Recusa", cor: 1 }, { campo: "duvida", rotulo: "Dúvida", cor: 3 }]} /> : <Vazio />}
        </Quadro>
        <Quadro titulo="Por que os fornecedores recusam" explica="Recusas de 2026 em diante, por motivo">
          {r.motivos.length ? <Deitadas dados={r.motivos} cor={1} /> : <Vazio />}
        </Quadro>
        <Quadro titulo="Orçamentos recebidos em cada ano" explica="Total anual · não muda com o filtro">
          {orcamentos.estado === "ok"
            ? <Barras dados={anual} series={[{ campo: "entregas", rotulo: "Orçamentos entregues", cor: 2 }]} altura={220} />
            : <Indisponivel oque="Orçamentos por ano" fonte={orcamentos} />}
        </Quadro>
      </Grade>
    </>
  );
}
