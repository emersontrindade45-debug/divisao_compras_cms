import Link from "next/link";
import { Atualizado, Indisponivel, Numero, Numeros, Tabela } from "@/components/painel/pecas";
import { num } from "@/components/painel/formato";
import {
  lerMotivos, orcamentosRecebidos, prazoDaFicha, responderam, type Ficha, type FornecedorDaFicha,
} from "@/lib/domain/painel/fichas";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { cn } from "@/lib/utils";
import { Busca, linkDaFicha, Secao, SeloDoPrazo } from "./pecas";

const LIMITE = 500;

function Motivos({ titulo, texto }: { titulo: string; texto: string }) {
  const motivos = lerMotivos(texto);
  return (
    <div>
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {motivos.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum registro.</p>
      ) : (
        <Tabela colunas={["Motivo", "Quantidade"]} linhas={motivos.map((m) => [m.rotulo, m.valor])} />
      )}
    </div>
  );
}

const Seguro = ({ href }: { href: string }) =>
  href.startsWith("https://mail.google.com/") ? (
    <a href={href} target="_blank" rel="noreferrer" className="text-primary underline-offset-2 hover:underline">Abrir pedido</a>
  ) : (
    <>—</>
  );

export function DetalheDaFicha({ ficha, fornecedores, situacao, hoje, atualizado }: {
  ficha: Ficha;
  fornecedores: Fonte<{ fornecedores: FornecedorDaFicha[]; atualizadoEm: string | null }>;
  situacao: string | null;
  hoje: string;
  atualizado: string | null;
}) {
  const prazo = prazoDaFicha(ficha, hoje);
  const daFicha = fornecedores.estado === "ok" ? fornecedores.fornecedores.filter((f) => f.processo === ficha.processo) : [];
  const situacoes = [...new Set(daFicha.map((f) => f.situacao))];
  const filtrados = situacao ? daFicha.filter((f) => f.situacao === situacao) : daFicha;
  const filtro = (rotulo: string, valor: string | null, quantos: number) => (
    <Link
      key={rotulo}
      href={valor ? `${linkDaFicha(ficha.processo)}&situacao=${encodeURIComponent(valor)}` : linkDaFicha(ficha.processo)}
      aria-current={situacao === valor ? "true" : undefined}
      className={cn("rounded-md border px-2 py-0.5 text-xs", situacao === valor && "border-primary bg-primary/10 font-medium")}
    >
      {rotulo} ({num(quantos)})
    </Link>
  );

  return (
    <>
      <Busca texto="" />
      <div>
        <Link href="/fichas" className="text-sm text-primary underline-offset-2 hover:underline">← Todos os processos</Link>
        <h2 className="text-xl font-bold">Processo {ficha.processo}</h2>
        <p className="text-sm text-muted-foreground">
          {ficha.objeto || "Sem objeto registrado (o objeto vem do assunto dos pedidos desde 01/12/2026)."}
        </p>
        {prazo ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <strong>Responder até:</strong> <SeloDoPrazo prazo={prazo} />
            {ficha.historicoDoPrazo && <span className="text-muted-foreground">Mudou: {ficha.historicoDoPrazo}</span>}
            <span>{prazo.acao}.</span>
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">Sem prazo registrado.</p>
        )}
      </div>

      <Numeros>
        <Numero titulo="Passagens pela Divisão" valor={num(ficha.passagens)} descricao="desde 27/06/2024" atualizado={atualizado} />
        <Numero titulo="Devoluções" valor={num(ficha.devolucoes)} descricao="da 4ª passagem em diante" atualizado={atualizado} />
        <Numero titulo="Fornecedores consultados" valor={num(ficha.consultados)} descricao="cada um contado uma vez" atualizado={atualizado} />
        <Numero titulo="Responderam" valor={num(responderam(ficha))} descricao="orçamento, recusa ou dúvida" atualizado={atualizado} />
        <Numero titulo="Orçamentos com documento" valor={num(orcamentosRecebidos(ficha))} descricao={`${num(ficha.semPedido)} sem pedido registrado`} atualizado={atualizado} />
        <Numero titulo="Orçamentos a conferir" valor={num(ficha.aConferir)} descricao={`mais ${num(ficha.doHistorico)} só no histórico (até 2024)`} atualizado={atualizado} />
        <Numero titulo="Recusas" valor={num(ficha.recusas)} descricao="fornecedores que disseram não" atualizado={atualizado} />
        <Numero titulo="Dúvidas" valor={num(ficha.duvidas)} descricao="fornecedores que perguntaram" atualizado={atualizado} />
      </Numeros>

      <Secao titulo="Sem resposta útil">
        <Tabela
          colunas={["Aguardando prazo", "Sem resposta", "E-mail não chegou", "Resposta incerta", "Outro retorno"]}
          linhas={[[ficha.aguardando, ficha.semResposta, ficha.naoChegou, ficha.incertas, ficha.outros]]}
        />
      </Secao>

      <Secao titulo="Motivos das recusas">
        <div className="grid gap-4 lg:grid-cols-2">
          <Motivos titulo="Desde 2026, por fornecedor" texto={ficha.motivosRecentes} />
          <Motivos titulo="Até 2025, por e-mail (outra unidade: não somar)" texto={ficha.motivosAntigos} />
        </div>
      </Secao>

      <Secao titulo="Quando o processo passou pela Divisão">
        <p className="text-sm tabular-nums">{ficha.datasDasPassagens || "Nenhuma passagem registrada desde 27/06/2024."}</p>
        {ficha.tipo && <p className="text-[13px] text-muted-foreground">Última: {ficha.tipo}</p>}
      </Secao>

      <Secao titulo="Fornecedores deste processo" explica="Quem enviou orçamento aparece primeiro.">
        {fornecedores.estado !== "ok" ? (
          <Indisponivel oque="Fornecedores" fonte={fornecedores} />
        ) : daFicha.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Nenhum pedido a fornecedor registrado para este processo.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              {filtro("Todos", null, daFicha.length)}
              {situacoes.map((s) => filtro(s, s, daFicha.filter((f) => f.situacao === s).length))}
            </div>
            <Tabela
              colunas={["Fornecedor", "Situação", "Motivo", "Resposta ou entrega", "Primeiro pedido", "E-mails", "Pedido", "Nome"]}
              linhas={filtrados.slice(0, LIMITE).map((f) => [
                f.fornecedor, f.situacao, f.motivo || "—", f.resposta || "—", f.primeiroPedido || "—", f.pedidos,
                <Seguro key="l" href={f.link} />,
                <span key="n" className="block max-w-56 truncate" title={f.nome}>{f.nome || "—"}</span>,
              ])}
            />
            {filtrados.length > LIMITE && (
              <p className="text-xs text-muted-foreground">Mostrando {num(LIMITE)} de {num(filtrados.length)}. A lista completa está na planilha.</p>
            )}
            <Atualizado em={fornecedores.atualizadoEm} />
          </>
        )}
      </Secao>
    </>
  );
}
