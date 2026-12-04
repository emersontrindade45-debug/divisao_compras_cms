import Link from "next/link";
import { linkDaFicha } from "@/components/fichas/pecas";
import type { Atualizado } from "@/lib/domain/painel/atualizacao";
import type { Ficha } from "@/lib/domain/painel/fichas";
import type { PassagemFinalizada, ProcessoNaDivisao } from "@/lib/domain/painel/naDivisao";
import { dataCurta } from "@/lib/domain/painel/periodo";
import { CATEGORIAS_PROCESSO, voltou } from "@/lib/domain/painel/processos";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { num } from "../formato";
import { Deitadas } from "../graficos";
import { Grade, Indisponivel, Intro, Numero, Numeros, Tabela } from "../pecas";
import { Quadro } from "../Quadro";

const RECENTES = 15;
const DIAS_RECEM_CHEGADO = 5;

const processo = (n: string) => <Link key={n} href={linkDaFicha(n)} className="font-semibold text-primary hover:underline">{n}</Link>;
const chegada = (p: { data: string; hora: string }) => `${dataCurta(p.data)}${p.hora ? ` ${p.hora}` : ""}`;
const tempo = (dias: number) => (dias === 0 ? "menos de 1 dia útil" : dias === 1 ? "1 dia útil" : `${dias} dias úteis`);

export function TelaAgora({ hoje, divisao, fichas }: {
  hoje: string;
  divisao: Fonte<{ lista: ProcessoNaDivisao[]; finalizadas: PassagemFinalizada[] } & Atualizado>;
  fichas: Fonte<{ fichas: Ficha[] } & Atualizado>;
}) {
  const titulo = (
    <Intro titulo="Processos na Divisão agora">
      <p>Situação de hoje, {dataCurta(hoje)}: remessas recebidas que ainda não têm a etiqueta “5. Finalizados”.</p>
    </Intro>
  );
  if (divisao.estado !== "ok") return <>{titulo}<Indisponivel oque="Processos na Divisão" fonte={divisao} /></>;
  const { lista, finalizadas, atualizadoEm } = divisao;
  const ficha = new Map(fichas.estado === "ok" ? fichas.fichas.map((f) => [f.processo, f]) : []);
  const recentes = lista.filter((p) => p.dias <= DIAS_RECEM_CHEGADO).length;
  return (
    <>
      {titulo}
      <Numeros>
        <Numero titulo="Estão na Divisão" valor={num(lista.length)} descricao="processos ainda não finalizados" atualizado={atualizadoEm} />
        <Numero titulo="Chegaram há pouco" valor={num(recentes)} descricao={`até ${DIAS_RECEM_CHEGADO} dias úteis`} atualizado={atualizadoEm} />
        <Numero titulo="Estão há mais tempo" valor={num(lista.length - recentes)} descricao={`mais de ${DIAS_RECEM_CHEGADO} dias úteis`} atualizado={atualizadoEm} />
        <Numero titulo="Voltaram além do normal" valor={num(lista.filter(voltou).length)} descricao="4ª passagem ou mais" atualizado={atualizadoEm} />
      </Numeros>
      {fichas.estado !== "ok" && <Indisponivel oque="Pedidos e orçamentos de cada processo" fonte={fichas} />}
      <Grade>
        <Quadro atualizado={atualizadoEm} titulo="Quais processos estão na Divisão" explica="Os que chegaram por último primeiro; clique no número para ver a ficha" largo>
          {lista.length ? (
            <Tabela
              inteira
              colunas={["Processo", "Tipo de compra", "Chegou em", "Está há", "Passagem", "Pedidos", "Consultados", "Orçamentos", "Responder até"]}
              linhas={lista.map((p) => {
                const f = ficha.get(p.processo);
                return [processo(p.processo), p.categoria, chegada(p), tempo(p.dias), `${p.ordem}ª`,
                  f?.situacaoAtual ?? "–", f ? f.consultados : "–", f ? f.orcamentos : "–", f?.responderAte || "–"];
              })}
            />
          ) : <p className="py-6 text-center text-sm text-muted-foreground">Nenhum processo na Divisão agora.</p>}
        </Quadro>
        {lista.length > 0 && (
          <Quadro atualizado={atualizadoEm} titulo="De que tipo são" explica="Processos na Divisão por tipo de compra" largo>
            <Deitadas dados={CATEGORIAS_PROCESSO.map((c) => ({ rotulo: c, valor: lista.filter((p) => p.categoria === c).length }))} />
          </Quadro>
        )}
        <Quadro atualizado={atualizadoEm} titulo="Finalizados por último" explica="Quanto tempo cada passagem ficou na Divisão" largo>
          {finalizadas.length ? (
            <Tabela
              colunas={["Processo", "Chegou em", "Finalizado em", "Ficou"]}
              linhas={finalizadas.slice(0, RECENTES).map((p) => [processo(p.processo), chegada(p), p.finalizadaEm, tempo(p.dias)])}
            />
          ) : <p className="py-6 text-center text-sm text-muted-foreground">Aparece conforme novas remessas forem etiquetadas.</p>}
        </Quadro>
      </Grade>
    </>
  );
}
