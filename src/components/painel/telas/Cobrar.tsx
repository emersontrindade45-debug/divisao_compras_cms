import { JANELA_SEM_RESPOSTA_DIAS, PEDIDOS_SEM_RESPOSTA, type FornecedorSemResposta } from "@/lib/domain/painel/pedidos";
import type { Atualizado } from "@/lib/domain/painel/atualizacao";
import { dataCurta } from "@/lib/domain/painel/periodo";
import { DIAS_UTEIS_CRITICO, type ProcessoParado } from "@/lib/domain/painel/processos";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { cn } from "@/lib/utils";
import { Deitadas } from "../graficos";
import { Grade, Indisponivel, Intro, Tabela } from "../pecas";
import { Quadro } from "../Quadro";

const LIMITE = 12;

function Prioridade({ dias }: { dias: number }) {
  const critico = dias > DIAS_UTEIS_CRITICO;
  return (
    <span className={cn("rounded-full border px-2 text-xs", critico ? "border-danger text-danger-strong" : "border-warning")}>
      {critico ? "▲ Crítico" : "● Atenção"}
    </span>
  );
}

export function TelaCobrar({ hoje, processos, pedidos }: {
  hoje: string;
  processos: Fonte<{ lista: ProcessoParado[] } & Atualizado>;
  pedidos: Fonte<{ lista: FornecedorSemResposta[] } & Atualizado>;
}) {
  const faixas = processos.estado === "ok"
    ? ([["Parado de 6 a 10 dias úteis", 6, 10], ["Parado de 11 a 20 dias úteis", 11, 20], ["Parado há mais de 20 dias úteis", 21, Infinity]] as const)
        .map(([rotulo, de, ate]) => ({ rotulo, valor: processos.lista.filter((p) => p.dias >= de && p.dias <= ate).length }))
    : [];
  return (
    <>
      <Intro titulo="O que cobrar hoje"><p>Situação de hoje, {dataCurta(hoje)}.</p></Intro>
      {processos.estado !== "ok" && <Indisponivel oque="Processos parados" fonte={processos} />}
      {pedidos.estado !== "ok" && <Indisponivel oque="Fornecedores sem resposta" fonte={pedidos} />}
      <Grade>
        {processos.estado === "ok" && (
          <>
            <Quadro atualizado={processos.atualizadoEm} titulo="Há quanto tempo os processos estão parados" explica="Mais de 5 dias úteis sem nova passagem" largo>
              {processos.lista.length ? <Deitadas dados={faixas} cor={1} largura={220} /> : <p className="py-6 text-center text-sm text-muted-foreground">Nenhum processo parado hoje.</p>}
            </Quadro>
            <Quadro atualizado={processos.atualizadoEm} titulo="Quais processos estão parados" explica={`${Math.min(LIMITE, processos.lista.length)} de ${processos.lista.length} · crítico: mais de ${DIAS_UTEIS_CRITICO} dias úteis`} largo>
              {processos.lista.length ? (
                <Tabela colunas={["Número do processo", "Tipo de compra", "Última passagem", "Parado há", "Prioridade"]}
                  linhas={processos.lista.slice(0, LIMITE).map((p) => [p.processo, p.categoria, dataCurta(p.ultima), `${p.dias} dias úteis`, <Prioridade key={p.processo} dias={p.dias} />])} />
              ) : <p className="py-6 text-center text-sm text-muted-foreground">Nenhum processo parado hoje.</p>}
            </Quadro>
          </>
        )}
        {pedidos.estado === "ok" && (
          <Quadro atualizado={pedidos.atualizadoEm} titulo="Quais fornecedores nunca respondem" explica={`${PEDIDOS_SEM_RESPOSTA}+ pedidos em ${JANELA_SEM_RESPOSTA_DIAS} dias, sem resposta · ${pedidos.lista.length} no total`} largo>
            {pedidos.lista.length
              ? <Tabela colunas={["Fornecedor", "Pedidos", "Último pedido"]} linhas={pedidos.lista.map((f) => [f.nome, f.pedidos, dataCurta(f.ultimo)])} />
              : <p className="py-6 text-center text-sm text-muted-foreground">Nenhum fornecedor nessa situação hoje.</p>}
          </Quadro>
        )}
      </Grade>
    </>
  );
}
