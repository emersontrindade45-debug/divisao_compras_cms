import { DESFECHOS, type ResumoPedidos } from "@/lib/domain/painel/pedidos";
import { Funil } from "../echarts";
import { Rosca } from "../graficos";
import { Vazio } from "../pecas";
import { Quadro } from "../Quadro";

const COR_DO_DESFECHO: Record<(typeof DESFECHOS)[number]["id"], number> = {
  orcamento: 2, recusa: 1, duvida: 3, incerta: 4, outra: 6, aguardando: 0, sem_resposta: -1, nao_chegou: 7,
};

export function QuadroFunil({ resumo, atualizado }: { resumo: ResumoPedidos; atualizado: string | null }) {
  const a = resumo.atual;
  const etapas = [
    { nome: "Pedidos enviados", valor: a.total },
    { nome: "E-mail chegou", valor: a.chegaram },
    { nome: "Fornecedor respondeu", valor: a.responderam },
    { nome: "Mandou orçamento", valor: a.orcamentos },
  ];
  return (
    <Quadro atualizado={atualizado} titulo="Do pedido de orçamento até o preço" explica="% sobre os pedidos enviados"
      tabela={{ colunas: ["Etapa", "Quantidade"], linhas: etapas.map((e) => [e.nome, e.valor]) }}>
      {a.total ? <Funil etapas={etapas} /> : <Vazio />}
    </Quadro>
  );
}

export function QuadroDesfechos({ resumo, atualizado }: { resumo: ResumoPedidos; atualizado: string | null }) {
  const dados = resumo.desfechos.map((d) => ({ rotulo: d.rotulo, valor: d.valor, cor: COR_DO_DESFECHO[d.id] }));
  return (
    <Quadro atualizado={atualizado} titulo="O que os fornecedores fizeram com o pedido" explica="% dos pedidos, por resultado"
      tabela={{ colunas: ["O que aconteceu", "Pedidos"], linhas: dados.filter((d) => d.valor).map((d) => [d.rotulo, d.valor]) }}>
      {resumo.atual.total ? <Rosca dados={dados} centro="pedidos enviados" /> : <Vazio />}
    </Quadro>
  );
}

export const AVISO_METODO = "A forma de contar os pedidos mudou em 2026.";
