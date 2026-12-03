"use client";

import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { percentual } from "@/lib/domain/painel/periodo";
import { useCores, type Cores } from "./cores";
import { num, pct } from "./formato";

export interface Serie {
  campo: string;
  rotulo: string;
  /** Posição na paleta; a cor acompanha a medida, não a ordem. */
  cor: number;
}

type Linhas = object[];

const eixo = (c: Cores) => ({ tick: { fill: c.apagado, fontSize: 11 }, axisLine: false, tickLine: false });
const dica = (c: Cores) => ({
  contentStyle: { background: c.fundo, border: `1px solid ${c.linha}`, borderRadius: 6, fontSize: 12, color: c.texto },
  itemStyle: { color: c.texto },
  labelStyle: { color: c.apagado },
  cursor: { fill: c.linha, opacity: 0.35 },
});
const legenda = (c: Cores) => (
  <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: c.texto }}>{v}</span>} />
);

export function Barras({ dados, series, altura = 260 }: { dados: Linhas; series: Serie[]; altura?: number }) {
  const c = useCores();
  return (
    <ResponsiveContainer width="100%" height={altura}>
      <BarChart data={dados} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={c.linha} vertical={false} />
        <XAxis dataKey="rotulo" {...eixo(c)} minTickGap={8} />
        <YAxis {...eixo(c)} allowDecimals={false} />
        <Tooltip {...dica(c)} />
        {series.length > 1 && legenda(c)}
        {series.map((s, i) => (
          <Bar key={s.campo} isAnimationActive={false} dataKey={s.campo} name={s.rotulo} stackId="a" fill={c.series[s.cor]}
            stroke={c.fundo} strokeWidth={series.length > 1 ? 1 : 0} maxBarSize={38} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Areas({ dados, series }: { dados: Linhas; series: Serie[] }) {
  const c = useCores();
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={dados} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={c.linha} vertical={false} />
        <XAxis dataKey="rotulo" {...eixo(c)} minTickGap={8} />
        <YAxis {...eixo(c)} allowDecimals={false} />
        <Tooltip {...dica(c)} />
        {legenda(c)}
        {series.map((s) => (
          <Area key={s.campo} isAnimationActive={false} dataKey={s.campo} name={s.rotulo} stroke={c.series[s.cor]}
            fill={c.series[s.cor]} fillOpacity={0.16} strokeWidth={2} dot={dados.length < 3} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function LinhaPercentual({ dados, campo, rotulo, cor }: { dados: Linhas; campo: string; rotulo: string; cor: number }) {
  const c = useCores();
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={dados} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={c.linha} vertical={false} />
        <XAxis dataKey="rotulo" {...eixo(c)} minTickGap={8} />
        <YAxis {...eixo(c)} unit="%" />
        <Tooltip {...dica(c)} />
        <Line isAnimationActive={false} dataKey={campo} name={rotulo} stroke={c.series[cor]} strokeWidth={2} dot={dados.length < 20} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function Deitadas({ dados, cor = 0, largura = 190 }: { dados: { rotulo: string; valor: number }[]; cor?: number; largura?: number }) {
  const c = useCores();
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, dados.length * 34 + 10)}>
      <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="rotulo" width={largura} {...eixo(c)} tick={{ fill: c.texto, fontSize: 12 }} interval={0} />
        <Tooltip {...dica(c)} />
        <Bar isAnimationActive={false} dataKey="valor" name="Quantidade" fill={c.series[cor]} radius={[0, 4, 4, 0]} barSize={18}>
          <LabelList dataKey="valor" position="right" fill={c.texto} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** `cor` -1 = cinza (ausência de resposta). */
export function Rosca({ dados, centro }: { dados: { rotulo: string; valor: number; cor: number }[]; centro: string }) {
  const c = useCores();
  const total = dados.reduce((s, d) => s + d.valor, 0);
  const fatias = dados.filter((d) => d.valor > 0).map((d) => ({ ...d, tinta: d.cor < 0 ? c.apagado : c.series[d.cor]! }));
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-52 flex-1">
        <ResponsiveContainer width="100%" height={200}>
          <PieChart>
            <Pie isAnimationActive={false} data={fatias} dataKey="valor" nameKey="rotulo" innerRadius={62} outerRadius={92} stroke={c.fundo} strokeWidth={2}>
              {fatias.map((d) => <Cell key={d.rotulo} fill={d.tinta} />)}
            </Pie>
            <Tooltip {...dica(c)} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <b className="text-3xl font-bold tabular-nums">{num(total)}</b>
          <span className="text-[11px] text-muted-foreground">{centro}</span>
        </div>
      </div>
      <ul className="min-w-52 flex-1 text-[13px]">
        {fatias.map((d) => (
          <li key={d.rotulo} className="flex items-center gap-2 border-b py-1 whitespace-nowrap">
            <i aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: d.tinta }} />
            {d.rotulo}
            <em className="ml-auto pl-2 text-base font-bold not-italic tabular-nums">{pct(percentual(d.valor, total))}</em>
          </li>
        ))}
      </ul>
    </div>
  );
}
