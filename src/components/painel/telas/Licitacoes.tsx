import { COMUNICACOES, MODALIDADES, type ResumoLicitacoes } from "@/lib/domain/painel/licitacoes";
import { dataCurta } from "@/lib/domain/painel/periodo";
import { Calendario } from "../echarts";
import { num } from "../formato";
import { Barras, Deitadas, Rosca } from "../graficos";
import { Delta, Grade, Intro, Numero, Numeros, Vazio } from "../pecas";
import { Quadro } from "../Quadro";

const DESCRICAO = {
  alteracoes: "retificação, suspensão, nova data",
  respostas: "nas conversas sobre avisos",
  esclarecimentos: "esclarecimento ou contestação",
  outras: "reenvios e demais e-mails",
} as const;

export function TelaLicitacoes({ resumo: r, inicio, de, atualizado }: { resumo: ResumoLicitacoes; inicio: string | null; de: string; atualizado: string | null }) {
  const { atual: a, anterior: b } = r;
  const series = COMUNICACOES.map((c, i) => ({ campo: c.id, rotulo: c.rotulo, cor: i + 1 }));
  const modalidades = r.modalidades.map((m) => ({ ...m, cor: MODALIDADES.findIndex((x) => x === m.rotulo) }));
  const temComunicacao = COMUNICACOES.some((c) => a[c.id] > 0);
  return (
    <>
      <Intro titulo="3 · Mensagens sobre as licitações">
        <p>Licitação = modalidade e número; abaixo, os e-mails sobre elas.</p>
        {inicio && de < inicio && <p>Registro de licitações desde {dataCurta(inicio)}.</p>}
      </Intro>
      <Numeros>
        <Numero destaque atualizado={atualizado} titulo="Licitações novas" valor={num(a.novas)} descricao="primeiro aviso de cada uma"><Delta atual={a.novas} anterior={b?.novas} /></Numero>
        {COMUNICACOES.map((c) => (
          <Numero key={c.id} atualizado={atualizado} titulo={c.rotulo} valor={num(a[c.id])} descricao={DESCRICAO[c.id]}><Delta atual={a[c.id]} anterior={b?.[c.id]} /></Numero>
        ))}
      </Numeros>
      <Grade>
        <Quadro atualizado={atualizado} titulo="Licitações novas ao longo do tempo" explica={`Licitações por ${r.passo}`} largo
          tabela={{ colunas: ["Período", "Licitações novas"], linhas: r.serie.map((s) => [s.rotulo, s.novas]) }}>
          {a.novas ? <Barras dados={r.serie} series={[{ campo: "novas", rotulo: "Licitações novas", cor: 0 }]} altura={220} /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo="E-mails sobre as licitações ao longo do tempo" explica={`E-mails por ${r.passo} e assunto`} largo
          tabela={{ colunas: ["Período", ...COMUNICACOES.map((c) => c.rotulo)], linhas: r.serie.map((s) => [s.rotulo, ...COMUNICACOES.map((c) => s[c.id])]) }}>
          {temComunicacao ? <Barras dados={r.serie} series={series} /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo="De que tipo são as licitações novas" explica="% por modalidade"
          tabela={{ colunas: ["Modalidade", "Licitações novas"], linhas: modalidades.map((m) => [m.rotulo, m.valor]) }}>
          {modalidades.length ? <Rosca dados={modalidades} centro="licitações novas" /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo="Quais licitações mudaram mais" explica="Número de e-mails de alteração">
          {r.maisMudaram.length ? <Deitadas dados={r.maisMudaram} cor={1} /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo={`Em que dias há mais e-mails de licitação (${r.ano})`} explica="Azul mais forte = mais e-mails" largo>
          <Calendario dias={r.calendario} ano={r.ano} nome="e-mails" />
        </Quadro>
      </Grade>
    </>
  );
}
