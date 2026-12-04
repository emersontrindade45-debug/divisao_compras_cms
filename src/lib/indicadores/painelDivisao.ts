import "server-only";
import { getSheetsClient, lerAbaAutenticado } from "@/lib/sheets/googleAuth";
import { lerCarimbo, type Atualizado } from "@/lib/domain/painel/atualizacao";
import {
  lerFichas, lerFornecedoresDasFichas, type Ficha, type FornecedorDaFicha, lerCotacoes, type Cotacao,
} from "@/lib/domain/painel/fichas";
import { juntarLicitacoes, type DadosLicitacoes } from "@/lib/domain/painel/licitacoes";
import { lerDetalhesDosRetornos, type DetalhesDosRetornos } from "@/lib/domain/painel/detalhesDoRetorno";
import { lerFinalizadas, type Finalizadas } from "@/lib/domain/painel/naDivisao";
import { juntarMotivos, type DadosMotivos } from "@/lib/domain/painel/motivos";
import { lerMotivosDaVolta, type MotivosDaVolta } from "@/lib/domain/painel/motivosDaVolta";
import { lerUsuarios, type Usuarios } from "@/lib/domain/painel/usuarios";
import { juntarPedidos, type DadosPedidos } from "@/lib/domain/painel/pedidos";
import { lerAbasDeRemessas, type DadosProcessos } from "@/lib/domain/painel/processos";
import { extrairIdDePlanilha } from "./fornecedores";

/**
 * Leitura das abas do painel da Divisão na planilha "Compras — Base de Dados", só pela conta de serviço.
 * Cada fonte falha sozinha e a falha vira "indisponivel" com o motivo, nunca zero (§9.93); falha não entra no cache.
 */

const TTL_MS = 300_000;
const ABA_DE_ANO = /^Remessas (\d{4})$/;

/** Carimbo gravado pelo script em outra aba; sem ele os números continuam valendo, só sem a hora. */
const carimboDe = (id: string, aba: string) => lerAbaAutenticado(id, aba).then(lerCarimbo, () => null);

export type Fonte<T> = ({ estado: "ok" } & T) | { estado: "nao_configurada" } | { estado: "indisponivel"; motivo: string };

type Leitura<T> = ({ ok: true } & T) | { ok: false; motivo: string };

function fonte<T>(descricao: string, ler: (id: string) => Promise<Leitura<T>>) {
  let cache: { id: string; em: number; valor: Fonte<T> } | null = null;
  let emAndamento: { id: string; promessa: Promise<Fonte<T>> } | null = null;

  async function buscar(id: string): Promise<Fonte<T>> {
    try {
      const r = await ler(id);
      if (!r.ok) return { estado: "indisponivel", motivo: r.motivo };
      const valor: Fonte<T> = { ...r, estado: "ok" };
      cache = { id, em: Date.now(), valor };
      return valor;
    } catch {
      return {
        estado: "indisponivel",
        motivo: `Sem acesso a ${descricao} (confira se a planilha foi compartilhada com a conta de serviço).`,
      };
    }
  }

  return async function carregar(): Promise<Fonte<T>> {
    const configurado = process.env.LEVANTAMENTO_GMAIL_PLANILHA_ID?.trim();
    if (!configurado) return { estado: "nao_configurada" };
    const id = extrairIdDePlanilha(configurado);
    if (!id) return { estado: "indisponivel", motivo: "O id da planilha (LEVANTAMENTO_GMAIL_PLANILHA_ID) não é válido." };
    if (cache && cache.id === id && Date.now() - cache.em < TTL_MS) return cache.valor;
    if (emAndamento?.id === id) return emAndamento.promessa;
    const promessa = buscar(id);
    emAndamento = { id, promessa };
    try {
      return await promessa;
    } finally {
      if (emAndamento?.promessa === promessa) emAndamento = null;
    }
  };
}

export const carregarProcessos = fonte<DadosProcessos & Atualizado>("às abas “Remessas”", async (id) => {
  const meta = await getSheetsClient().spreadsheets.get({ spreadsheetId: id, fields: "sheets.properties.title" });
  const titulos = (meta.data.sheets ?? [])
    .map((s) => s.properties?.title ?? "")
    .filter((t) => ABA_DE_ANO.test(t))
    .sort();
  if (titulos.length === 0) return { ok: false, motivo: "A planilha não tem abas “Remessas <ano>”." };
  const [abas, atualizadoEm] = await Promise.all([
    Promise.all(titulos.map(async (titulo) => ({ titulo, linhas: await lerAbaAutenticado(id, titulo) }))),
    carimboDe(id, "Painel Remessas"),
  ]);
  const r = lerAbasDeRemessas(abas);
  return r.ok ? { ...r, atualizadoEm } : r;
});

export const carregarPedidos = fonte<DadosPedidos & Atualizado>("às abas “Hist_Pedidos” e “Consultas”", async (id) => {
  const [historico, consultas, atualizadoEm] = await Promise.all([
    lerAbaAutenticado(id, "Hist_Pedidos"), lerAbaAutenticado(id, "Consultas"), carimboDe(id, "Resumo"),
  ]);
  // O script regrava a "Consultas" apagando-a primeiro: sem linhas é leitura no meio da gravação, não "zero pedidos".
  if (consultas.length < 2) {
    return { ok: false, motivo: "A aba “Consultas” está vazia (pode estar sendo atualizada). Tente de novo em instantes." };
  }
  const r = juntarPedidos(historico, consultas);
  return r.ok ? { ...r, atualizadoEm } : r;
});

export const carregarLicitacoes = fonte<DadosLicitacoes & Atualizado>("às abas “Hist_Licitacoes” e “Auto_Licitacoes”", async (id) => {
  const [historico, diaria] = await Promise.all([lerAbaAutenticado(id, "Hist_Licitacoes"), lerAbaAutenticado(id, "Auto_Licitacoes")]);
  const r = juntarLicitacoes(historico, diaria);
  // o script das licitações carimba a própria linha de cabeçalho da aba diária
  return r.ok ? { ...r, atualizadoEm: lerCarimbo(diaria.slice(0, 1)) } : r;
});

export const carregarMotivos = fonte<DadosMotivos & Atualizado>("às abas “Hist_Mensal” e “Auto_Mensal”", async (id) => {
  const [historico, diaria, atualizadoEm] = await Promise.all([
    lerAbaAutenticado(id, "Hist_Mensal"), lerAbaAutenticado(id, "Auto_Mensal"), carimboDe(id, "Painel"),
  ]);
  // como a "Consultas": a "Auto_Mensal" é apagada antes de regravar
  if (historico.length < 2 || diaria.length < 2) {
    return { ok: false, motivo: "O resumo mensal está vazio (pode estar sendo atualizado). Tente de novo em instantes." };
  }
  const r = juntarMotivos(historico, diaria);
  return r.ok ? { ...r, atualizadoEm } : r;
});

export const carregarFinalizadas = fonte<{ finalizadas: Finalizadas } & Atualizado>(
  "à aba “Remessas_Finalizadas” (criada pelo script remessasFinalizadas)",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Remessas_Finalizadas");
    const r = lerFinalizadas(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);

export const carregarUsuarios = fonte<{ usuarios: Usuarios } & Atualizado>(
  "à aba “Remessas_Usuarios” (criada pelo script remessasFinalizadas)",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Remessas_Usuarios");
    const r = lerUsuarios(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);

export const carregarMotivosDaVolta = fonte<{ motivos: MotivosDaVolta } & Atualizado>(
  "à aba “Remessas_Motivos” (criada pelo script remessasFinalizadas)",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Remessas_Motivos");
    const r = lerMotivosDaVolta(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);

export const carregarDetalhesDosRetornos = fonte<{ detalhes: DetalhesDosRetornos } & Atualizado>(
  "à aba “Retornos_Detalhe” (criada pelo script remessasFinalizadas)",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Retornos_Detalhe");
    const r = lerDetalhesDosRetornos(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);

/** Fichas por processo: a planilha já entrega as contagens prontas (fichaProcesso.gs). */
export const carregarFichas = fonte<{ fichas: Ficha[] } & Atualizado>("à aba “Fichas_Base”", async (id) => {
  const linhas = await lerAbaAutenticado(id, "Fichas_Base");
  const r = lerFichas(linhas);
  return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
});

export const carregarCotacoesDasFichas = fonte<{ cotacoes: Cotacao[] } & Atualizado>(
  "à aba “Fichas_Cotacoes”",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Fichas_Cotacoes");
    const r = lerCotacoes(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);

export const carregarFornecedoresDasFichas = fonte<{ fornecedores: FornecedorDaFicha[] } & Atualizado>(
  "à aba “Fichas_Fornecedores”",
  async (id) => {
    const linhas = await lerAbaAutenticado(id, "Fichas_Fornecedores");
    const r = lerFornecedoresDasFichas(linhas);
    return r.ok ? { ...r, atualizadoEm: lerCarimbo(linhas.slice(0, 1)) } : r;
  },
);
