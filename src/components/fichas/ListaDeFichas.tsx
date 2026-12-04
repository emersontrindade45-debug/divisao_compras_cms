import Link from "next/link";
import { Atualizado, Tabela } from "@/components/painel/pecas";
import { orcamentosRecebidos, prazosEmAndamento, responderam, type Ficha } from "@/lib/domain/painel/fichas";
import { Busca, linkDaFicha, Secao, SeloDoPrazo } from "./pecas";

const LIMITE = 100;

const Abrir = ({ processo }: { processo: string }) => (
  <Link href={linkDaFicha(processo)} className="font-medium text-primary underline-offset-2 hover:underline">{processo}</Link>
);

export function ListaDeFichas({ todas, encontradas, texto, hoje, atualizado }: {
  todas: Ficha[]; encontradas: Ficha[]; texto: string; hoje: string; atualizado: string | null;
}) {
  const prazos = prazosEmAndamento(todas, hoje);
  return (
    <>
      <Busca texto={texto} />
      {!texto && (
        <Secao
          titulo="Prazos para os fornecedores responderem"
          explica="Pedidos enviados desde 01/12/2026: prazos abertos e vencidos há até 30 dias com menos de 3 orçamentos."
        >
          {prazos.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nenhum prazo pedindo atenção.</p>
          ) : (
            <Tabela
              colunas={["Processo", "Objeto", "Responder até", "Orçamentos", "A conferir", "Mudanças de prazo", "O que fazer"]}
              linhas={prazos.map((p) => [
                <Abrir key="p" processo={p.processo} />, p.objeto || "—", <SeloDoPrazo key="s" prazo={p} />,
                p.orcamentos, p.aConferir, p.mudancas, p.acao,
              ])}
            />
          )}
        </Secao>
      )}
      <Secao
        titulo={texto ? `Processos encontrados para “${texto}”` : "Processos com movimento mais recente"}
        explica={`${encontradas.length} de ${todas.length} processos${encontradas.length > LIMITE ? `; mostrando ${LIMITE}` : ""}.`}
      >
        {encontradas.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhum processo encontrado.</p>
        ) : (
          <Tabela
            colunas={["Processo", "Objeto", "Passagens", "Devoluções", "Consultados", "Responderam", "Orçamentos", "Última passagem", "Último pedido"]}
            linhas={encontradas.slice(0, LIMITE).map((f) => [
              <Abrir key="p" processo={f.processo} />, f.objeto || "—", f.passagens, f.devolucoes, f.consultados, responderam(f),
              orcamentosRecebidos(f), f.ultimaPassagem || "—", f.ultimoPedido || "—",
            ])}
          />
        )}
        <Atualizado em={atualizado} />
      </Secao>
    </>
  );
}
