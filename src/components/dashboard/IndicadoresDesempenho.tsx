import { Ban, HelpCircle, Mail, MailX, Timer } from "lucide-react";
import { MetricCard } from "@/components/common/MetricCard";
import {
  textoCobertura,
  variacao,
  type Indicador,
} from "@/lib/domain/indicadores/desempenho";
import type { CamadaDesempenho, ParIndicador } from "@/lib/indicadores/desempenho";

const COTACOES = { singular: "cotação", plural: "cotações" };
const RESPOSTAS = { singular: "resposta", plural: "respostas" };

function valor(ind: Indicador, sufixo: string): string {
  return ind.valor === null ? "—" : `${ind.valor.toLocaleString("pt-BR")}${sufixo}`;
}

function delta(par: ParIndicador, sentido: "menor_melhor" | "maior_melhor", sufixo: string) {
  const v = variacao(par.atual, par.anterior, sentido);
  if (!v) return undefined;
  const seta = v.diferenca > 0 ? "▲" : "▼";
  return {
    value: `${seta} ${Math.abs(v.diferenca).toLocaleString("pt-BR")}${sufixo} vs. anterior`,
    positive: v.melhorou,
  };
}

/**
 * Indicadores de resposta dos fornecedores. Os quatro que liam do banco da plataforma (tempo até a 1ª
 * referência, fonte pública, tempo até a série mínima, preços até a suficiência) saíram do painel por
 * decisão do usuário (2026-12-02): o painel lê só a planilha de métricas.
 */
export function IndicadoresDesempenho({ dados }: { dados: CamadaDesempenho }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <MetricCard
        label="Fornecedores que responderam com uma dúvida"
        value={valor(dados.duvidas.atual, "%")}
        delta={delta(dados.duvidas, "maior_melhor", " p.p.")}
        hint={`${dados.contagem.duvidas} de ${dados.contagem.consultadas} consultas · quiseram entender melhor o pedido`}
        icon={HelpCircle}
        href="/cotacoes"
      />
      <MetricCard
        label="Fornecedores que mandaram orçamento"
        value={valor(dados.orcamentos.atual, "%")}
        delta={delta(dados.orcamentos, "maior_melhor", " p.p.")}
        hint={`${dados.contagem.orcamentos} de ${dados.contagem.consultadas} consultas · ${dados.contagem.aConfirmar} fornecedor(es) com resposta ainda a confirmar`}
        icon={Mail}
        href="/cotacoes"
      />
      <MetricCard
        label="Fornecedores que disseram não"
        value={valor(dados.recusas.atual, "%")}
        delta={delta(dados.recusas, "menor_melhor", " p.p.")}
        hint={`${dados.contagem.recusas} de ${dados.contagem.consultadas} consultas · recusaram por não vender, não poder agora ou outro motivo`}
        icon={Ban}
        href="/cotacoes"
      />
      <MetricCard
        label="Em quanto tempo o fornecedor responde"
        value={valor(dados.tempoResposta.atual, " dias")}
        delta={delta(dados.tempoResposta, "menor_melhor", "d")}
        hint={`Do envio do pedido até a resposta (mediana). ${textoCobertura(dados.tempoResposta.atual, RESPOSTAS)}`}
        icon={Timer}
      />
      <MetricCard
        label="E-mails que não chegaram ao fornecedor"
        value={valor(dados.emailsInvalidos.atual, "%")}
        delta={delta(dados.emailsInvalidos, "menor_melhor", " p.p.")}
        hint={textoCobertura(dados.emailsInvalidos.atual, COTACOES)}
        icon={MailX}
      />
    </div>
  );
}
