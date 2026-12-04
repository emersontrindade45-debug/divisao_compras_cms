import Link from "next/link";
import { Atualizado, Indisponivel, Numero, Numeros, Tabela } from "@/components/painel/pecas";
import { num } from "@/components/painel/formato";
import {
  lerMotivos, orcamentosRecebidos, prazoDaFicha, responderam, type Cotacao, type Ficha, type FornecedorDaFicha,
} from "@/lib/domain/painel/fichas";
import type { Fonte } from "@/lib/indicadores/painelDivisao";
import { cn } from "@/lib/utils";
import { Busca, linkDaFicha, Secao, SeloDoPrazo } from "./pecas";

const LIMITE = 500;

type Fornecedores = Fonte<{ fornecedores: FornecedorDaFicha[]; atualizadoEm: string | null }>;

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

/** "a; b; c" escrito pela planilha, um item por linha. */
function Linhas({ titulo, texto, vazio }: { titulo: string; texto: string; vazio: string }) {
  const itens = texto.split(";").map((x) => x.trim()).filter(Boolean);
  return (
    <div>
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {itens.length === 0 ? (
        <p className="text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="max-h-40 overflow-auto text-sm tabular-nums">
          {itens.map((x, i) => <li key={i}>{x}</li>)}
        </ul>
      )}
    </div>
  );
}

function FornecedoresDaCotacao({ cotacao, fornecedores, situacao }: {
  cotacao: Cotacao; fornecedores: Fornecedores; situacao: string | null;
}) {
  if (fornecedores.estado !== "ok") return <Indisponivel oque="Fornecedores" fonte={fornecedores} />;
  const todos = fornecedores.fornecedores.filter((f) => f.processo === cotacao.processo && f.cotacao === cotacao.numero);
  if (todos.length === 0) {
    return <p className="py-4 text-center text-sm text-muted-foreground">Nenhum fornecedor registrado nesta cotação.</p>;
  }
  const filtrados = situacao ? todos.filter((f) => f.situacao === situacao) : todos;
  const filtro = (rotulo: string, valor: string | null, quantos: number) => (
    <Link
      key={rotulo}
      href={linkDaFicha(cotacao.processo, cotacao.numero, valor)}
      aria-current={situacao === valor ? "true" : undefined}
      className={cn("rounded-md border px-2 py-0.5 text-xs", situacao === valor && "border-primary bg-primary/10 font-medium")}
    >
      {rotulo} ({num(quantos)})
    </Link>
  );
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {filtro("Todos", null, todos.length)}
        {[...new Set(todos.map((f) => f.situacao))].map((s) => filtro(s, s, todos.filter((f) => f.situacao === s).length))}
      </div>
      <Tabela
        colunas={["Fornecedor", "Situação", "Resposta ou entrega", "Pedido", "Motivo", "E-mails", "Link", "Nome"]}
        linhas={filtrados.slice(0, LIMITE).map((f) => [
          f.fornecedor, f.situacao, f.resposta || "—", f.pedido || "—", f.motivo || "—", f.pedidos,
          <Seguro key="l" href={f.link} />,
          <span key="n" className="block max-w-56 truncate" title={f.nome}>{f.nome || "—"}</span>,
        ])}
      />
      {filtrados.length > LIMITE && (
        <p className="text-xs text-muted-foreground">Mostrando {num(LIMITE)} de {num(filtrados.length)}. A lista completa está na planilha.</p>
      )}
      <Atualizado em={fornecedores.atualizadoEm} />
    </>
  );
}

function CotacaoEscolhida({ cotacao: c, atual, fornecedores, situacao, atualizado }: {
  cotacao: Cotacao; atual: boolean; fornecedores: Fornecedores; situacao: string | null; atualizado: string | null;
}) {
  return (
    <>
      <div>
        <h2 className="text-lg font-bold">Cotação {c.numero} {atual ? "(atual)" : "(anterior)"}</h2>
        <p className="text-sm text-muted-foreground">{c.situacao}. Os números abaixo são só desta cotação.</p>
      </div>
      {c.disparosSemDetalhe > 0 && (
        <p className="rounded-md bg-warning/15 px-3 py-2 text-sm">
          Há pedido conhecido só pelo histórico: aparece a data e a quantidade de destinatários, sem detalhe de quem respondeu.
        </p>
      )}
      <Numeros>
        <Numero titulo="Fornecedores consultados" valor={num(c.consultados)} descricao="cada um contado uma vez" atualizado={atualizado} />
        <Numero titulo="Responderam" valor={num(responderam(c))} descricao="orçamento, recusa ou dúvida" atualizado={atualizado} />
        <Numero titulo="Orçamentos com documento" valor={num(orcamentosRecebidos(c))} descricao={`${num(c.semPedido)} sem pedido registrado`} atualizado={atualizado} />
        <Numero titulo="Orçamentos a conferir" valor={num(c.aConferir)} descricao={`mais ${num(c.doHistorico)} só no histórico (até 2024)`} atualizado={atualizado} />
        <Numero titulo="Recusas" valor={num(c.recusas)} descricao="fornecedores que disseram não" atualizado={atualizado} />
        <Numero titulo="Dúvidas" valor={num(c.duvidas)} descricao="fornecedores que perguntaram" atualizado={atualizado} />
      </Numeros>

      <Secao titulo="Datas e horários" explica="Quando entrou na Divisão, quando os pedidos saíram e quando voltou resposta.">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Linhas titulo="Entrou na Divisão (remessas)" texto={c.entradas} vazio="Sem remessa registrada." />
          <Linhas titulo="Pedidos enviados (destinatários)" texto={c.disparos} vazio="Nenhum pedido registrado." />
          <Linhas titulo="Primeiro orçamento" texto={c.primeiroOrcamento} vazio="Nenhum até agora." />
          <Linhas titulo="Último retorno de fornecedor" texto={c.ultimoRetorno} vazio="Nenhum até agora." />
        </div>
      </Secao>

      <Secao titulo="Sem resposta útil">
        <Tabela
          colunas={["Aguardando prazo", "Sem resposta", "E-mail não chegou", "Resposta incerta", "Outro retorno"]}
          linhas={[[c.aguardando, c.semResposta, c.naoChegou, c.incertas, c.outros]]}
        />
      </Secao>

      <Secao titulo="Fornecedores desta cotação" explica="Quem enviou orçamento aparece primeiro.">
        <FornecedoresDaCotacao cotacao={c} fornecedores={fornecedores} situacao={situacao} />
        {c.motivos && <Motivos titulo="Motivos das recusas desta cotação" texto={c.motivos} />}
      </Secao>
    </>
  );
}

export function DetalheDaFicha({ ficha, cotacoes, fornecedores, cotacaoPedida, situacao, hoje, atualizado, voltas }: {
  ficha: Ficha;
  cotacoes: Fonte<{ cotacoes: Cotacao[]; atualizadoEm: string | null }>;
  fornecedores: Fornecedores;
  cotacaoPedida: number | null;
  situacao: string | null;
  hoje: string;
  atualizado: string | null;
  voltas?: React.ReactNode;
}) {
  const prazo = prazoDaFicha(ficha, hoje);
  const doProcesso = cotacoes.estado === "ok"
    ? cotacoes.cotacoes.filter((c) => c.processo === ficha.processo).sort((a, b) => b.numero - a.numero)
    : [];
  const escolhida = doProcesso.find((c) => c.numero === cotacaoPedida) ?? doProcesso[0];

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
        <Numero titulo="Cotações" valor={num(ficha.cotacoes)} descricao="rodadas de entrada e pedido" atualizado={atualizado} />
      </Numeros>

      {voltas}

      {cotacoes.estado !== "ok" ? (
        <Indisponivel oque="Cotações" fonte={cotacoes} />
      ) : !escolhida ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma cotação registrada para este processo.</p>
      ) : (
        <>
          <Secao titulo="Cotações deste processo" explica="A atual primeiro. Clique no número para ver os detalhes.">
            <Tabela
              colunas={["Cotação", "Situação", "Entradas", "Primeiro pedido", "Consultados", "Responderam", "Orçamentos", "Primeiro orçamento"]}
              linhas={doProcesso.map((c, i) => [
                <Link
                  key="n"
                  href={linkDaFicha(ficha.processo, c.numero)}
                  aria-current={c === escolhida ? "true" : undefined}
                  className={cn("text-primary underline-offset-2 hover:underline", c === escolhida && "font-bold")}
                >
                  {c.numero}{i === 0 ? " (atual)" : ""}
                </Link>,
                c.situacao, c.quantidadeDeEntradas, c.primeiroPedido || "—", c.consultados, responderam(c),
                orcamentosRecebidos(c), c.primeiroOrcamento || "—",
              ])}
            />
          </Secao>
          <CotacaoEscolhida
            cotacao={escolhida}
            atual={escolhida === doProcesso[0]}
            fornecedores={fornecedores}
            situacao={situacao}
            atualizado={cotacoes.atualizadoEm}
          />
        </>
      )}

      {ficha.motivosAntigos && (
        <Secao titulo="Motivos de recusa até 2025" explica="Contados por e-mail, no processo todo: não somar com os das cotações.">
          <Motivos titulo="Até 2025" texto={ficha.motivosAntigos} />
        </Secao>
      )}
    </>
  );
}
