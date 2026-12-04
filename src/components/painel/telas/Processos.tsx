import type { Atualizado } from "@/lib/domain/painel/atualizacao";
import { INICIO_MOTIVOS, type resumirMotivosDaVolta } from "@/lib/domain/painel/motivosDaVolta";
import { dataCurta } from "@/lib/domain/painel/periodo";
import type { ResumoProcessos } from "@/lib/domain/painel/processos";
import { Calendario, Fluxo } from "../echarts";
import { num, pct } from "../formato";
import { Barras, Deitadas, LinhaPercentual, Rosca } from "../graficos";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { Delta, Grade, Indisponivel, Intro, Numero, Numeros, Vazio } from "../pecas";
import { Quadro } from "../Quadro";

export function TelaProcessos({ resumo: r, motivos, inicio, de, atualizado }: {
  resumo: ResumoProcessos;
  motivos: Fonte<{ resumo: ReturnType<typeof resumirMotivosDaVolta> } & Atualizado>;
  inicio: string | null;
  de: string;
  atualizado: string | null;
}) {
  const { atual: a, anterior: b } = r;
  const categorias = r.categorias.map((c, i) => ({ ...c, cor: i }));
  return (
    <>
      <Intro titulo="1 · Processos de compra que chegam à Divisão">
        <p>Voltou = 4ª passagem ou mais pela Divisão.</p>
        {inicio && de < inicio && <p>Registro de processos desde {dataCurta(inicio)}.</p>}
      </Intro>
      <Numeros>
        <Numero atualizado={atualizado} titulo="Processos diferentes" valor={num(a.processos)} descricao="cada um conta uma vez"><Delta atual={a.processos} anterior={b?.processos} /></Numero>
        <Numero atualizado={atualizado} titulo="Passagens pela Divisão" valor={num(a.passagens)} descricao="total de chegadas"><Delta atual={a.passagens} anterior={b?.passagens} /></Numero>
        <Numero atualizado={atualizado} titulo="Processos que voltaram" valor={num(a.voltaram)} descricao="4ª passagem ou mais"><Delta atual={a.voltaram} anterior={b?.voltaram} bomSobe={false} /></Numero>
        <Numero atualizado={atualizado} titulo="Percentual que voltou" valor={pct(a.taxa)} descricao="dos processos do período"><Delta atual={a.taxa} anterior={b?.taxa} bomSobe={false} pontos /></Numero>
      </Numeros>
      <Grade>
        <Quadro atualizado={atualizado} titulo="Quantas vezes os processos chegaram" explica={`Passagens por ${r.passo}; laranja = voltas`} largo
          tabela={{ colunas: ["Período", "Passagens normais", "Voltas além do normal"], linhas: r.serie.map((s) => [s.rotulo, s.normais, s.voltas]) }}>
          <Barras dados={r.serie} series={[{ campo: "normais", rotulo: "Passagens normais (1ª a 3ª)", cor: 0 }, { campo: "voltas", rotulo: "Voltas além do normal (4ª em diante)", cor: 1 }]} />
        </Quadro>
        <Quadro atualizado={atualizado} titulo="As voltas estão aumentando ou diminuindo?" explica="% que voltou; descer é melhorar"
          tabela={{ colunas: ["Período", "Percentual que voltou"], linhas: r.serie.map((s) => [s.rotulo, pct(s.taxa)]) }}>
          <LinhaPercentual dados={r.serie} campo="taxa" rotulo="Percentual que voltou" cor={1} />
        </Quadro>
        <Quadro atualizado={atualizado} titulo="Que tipo de compra chega" explica="Processos por categoria"
          tabela={{ colunas: ["Categoria", "Processos"], linhas: categorias.map((c) => [c.rotulo, c.valor]) }}>
          {a.processos ? <Rosca dados={categorias} centro="processos" /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo="Que tipo de compra volta mais" explica="Faixa mais grossa = mais processos"
          tabela={{ colunas: ["Categoria", "Processos", "Voltaram"], linhas: r.categorias.map((c) => [c.rotulo, c.valor, c.voltaram]) }}>
          {a.processos ? <Fluxo categorias={r.categorias} /> : <Vazio />}
        </Quadro>
        {motivos.estado !== "ok" ? (
          <div className="lg:col-span-2"><Indisponivel oque="Motivos das voltas" fonte={motivos} /></div>
        ) : (
          <Quadro atualizado={motivos.atualizadoEm} titulo="Por que os processos voltaram" largo
            explica={`Voltas do período: ${num(motivos.resumo.regulares)} regulares, ${num(motivos.resumo.comProblema)} com outro motivo, ${num(motivos.resumo.sem)} sem motivo (cobrado desde ${dataCurta(INICIO_MOTIVOS)})`}>
            {motivos.resumo.porMotivo.length ? <Deitadas dados={motivos.resumo.porMotivo} cor={3} /> : <Vazio />}
          </Quadro>
        )}
        <Quadro atualizado={atualizado} titulo="Quais processos voltaram mais vezes" explica="8 primeiros · voltas no período">
          {r.maisVoltaram.length ? <Deitadas dados={r.maisVoltaram} cor={1} largura={150} /> : <Vazio />}
        </Quadro>
        <Quadro atualizado={atualizado} titulo={`Em que dias chegam mais processos (${r.ano})`} explica="Azul mais forte = mais processos" largo>
          <Calendario dias={r.calendario} ano={r.ano} nome="passagens de processos" />
        </Quadro>
      </Grade>
    </>
  );
}
