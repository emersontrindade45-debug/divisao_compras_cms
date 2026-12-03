"use client";

import { useEffect, useRef } from "react";
import type { ECharts, EChartsOption } from "echarts";
import { MESES, dataCurta, percentual } from "@/lib/domain/painel/periodo";
import { useCores, type Cores } from "./cores";
import { num, pct } from "./formato";

/** ECharts só é baixado nas telas que o usam. */
function Grafico({ opcao, altura, rotulo }: { opcao: EChartsOption; altura: number; rotulo: string }) {
  const alvo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let grafico: ECharts | null = null;
    let observador: ResizeObserver | null = null;
    let desmontado = false;
    void import("echarts").then((echarts) => {
      if (desmontado || !alvo.current) return;
      grafico = echarts.init(alvo.current, null, { renderer: "svg" });
      grafico.setOption({ animationDuration: 300, ...opcao });
      observador = new ResizeObserver(() => grafico?.resize());
      observador.observe(alvo.current);
    });
    return () => {
      desmontado = true;
      observador?.disconnect();
      grafico?.dispose();
    };
  }, [opcao]);
  return <div ref={alvo} role="img" aria-label={rotulo} style={{ height: altura, width: "100%" }} />;
}

const base = (c: Cores) => ({
  textStyle: { color: c.texto, fontFamily: "inherit" },
  tooltip: { backgroundColor: c.fundo, borderColor: c.linha, textStyle: { color: c.texto, fontSize: 12 } },
});

const AZUIS = ["#16579f", "#1f6cc4", "#257de0", "#5a9ee9"];

export function Funil({ etapas }: { etapas: { nome: string; valor: number }[] }) {
  const c = useCores();
  const total = etapas[0]?.valor ?? 0;
  const opcao: EChartsOption = {
    ...base(c),
    series: [{
      type: "funnel", sort: "none", left: 0, right: "40%", top: 6, bottom: 6, minSize: "14%", gap: 2, max: total || 1,
      itemStyle: { borderWidth: 0 },
      // rótulos em coluna própria: presos à borda de cada fatia, cobriam o desenho quando a queda é grande
      labelLine: { show: false },
      labelLayout: { x: "63%" },
      label: {
        position: "right", color: c.texto, fontSize: 12, lineHeight: 19,
        formatter: (p) => `${p.name}\n{n|${num(Number(p.value))} · ${pct(percentual(Number(p.value), total))}}`,
        rich: { n: { fontSize: 17, fontWeight: "bold", color: c.texto, lineHeight: 24 } },
      },
      data: etapas.map((e, i) => ({ name: e.nome, value: e.valor, itemStyle: { color: AZUIS[i] } })),
    }],
  };
  return <Grafico opcao={opcao} altura={260} rotulo={etapas.map((e) => `${e.nome}: ${e.valor}`).join("; ")} />;
}

export function Calendario({ dias, ano, nome }: { dias: [string, number][]; ano: string; nome: string }) {
  const c = useCores();
  const b = base(c);
  const opcao: EChartsOption = {
    ...b,
    tooltip: {
      ...b.tooltip,
      formatter: (p) => {
        const [dia, valor] = (p as unknown as { value: [string, number] }).value;
        return `${dataCurta(dia)}: ${valor} ${nome}`;
      },
    },
    visualMap: {
      min: 0, max: Math.max(1, ...dias.map((d) => d[1])), orient: "horizontal", left: "center", bottom: 0,
      itemHeight: 90, itemWidth: 10, text: ["mais", "menos"], textStyle: { color: c.apagado, fontSize: 11 },
      inRange: { color: [c.neutro, c.series[0]!] },
    },
    calendar: {
      range: ano, left: 34, right: 8, top: 22, bottom: 40, cellSize: ["auto", 15],
      splitLine: { lineStyle: { color: c.apagado, width: 1 } },
      itemStyle: { color: "transparent", borderColor: c.fundo, borderWidth: 2 },
      yearLabel: { show: false },
      dayLabel: { firstDay: 1, color: c.apagado, fontSize: 10, nameMap: ["D", "S", "T", "Q", "Q", "S", "S"] },
      monthLabel: { color: c.apagado, fontSize: 11, nameMap: MESES },
    },
    series: [{ type: "heatmap", coordinateSystem: "calendar", data: dias }],
  };
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[700px]"><Grafico opcao={opcao} altura={190} rotulo={`Calendário de ${nome} em ${ano}`} /></div>
    </div>
  );
}

const VOLTOU = "Voltou além do normal";
const NORMAL = "Seguiu o trâmite normal";

export function Fluxo({ categorias }: { categorias: { rotulo: string; valor: number; voltaram: number }[] }) {
  const c = useCores();
  const links = categorias.flatMap((k) => [
    { source: k.rotulo, target: NORMAL, value: k.valor - k.voltaram },
    { source: k.rotulo, target: VOLTOU, value: k.voltaram },
  ]).filter((l) => l.value > 0);
  const nomes = [...new Set(links.flatMap((l) => [l.source, l.target]))];
  const opcao: EChartsOption = {
    ...base(c),
    series: [{
      type: "sankey", left: 4, right: 170, top: 8, bottom: 8, nodeGap: 14, draggable: false,
      label: { color: c.texto, fontSize: 12 },
      lineStyle: { color: "source", opacity: 0.28, curveness: 0.5 },
      data: nomes.map((name) => ({ name, itemStyle: { color: c.series[name === VOLTOU ? 1 : name === NORMAL ? 2 : 0] } })),
      links,
    }],
  };
  return <Grafico opcao={opcao} altura={260} rotulo="Fluxo da categoria do processo até ter voltado ou não" />;
}
