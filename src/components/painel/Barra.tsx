import Link from "next/link";
import { INICIO_DO_HISTORICO, TIPOS_PERIODO, type EstadoPeriodo, type Periodo } from "@/lib/domain/painel/periodo";
import { cn } from "@/lib/utils";
import { ABAS, endereco, type Aba } from "./rotas";

const CAMPO = "rounded-md border bg-card px-2 py-1 text-sm";
const SETA = "flex size-8 items-center justify-center rounded-md border bg-card text-lg leading-none";

function Seta({ href, rotulo, children }: { href: string | null; rotulo: string; children: string }) {
  if (!href) return <span aria-hidden className={cn(SETA, "opacity-30")}>{children}</span>;
  return <Link href={href} scroll={false} aria-label={rotulo} className={SETA}>{children}</Link>;
}

/** Telas e filtro de período. Tudo fica na URL, então um link reproduz o que se está vendo. */
export function Barra({ aba, estado, periodo, hoje }: { aba: Aba; estado: EstadoPeriodo; periodo: Periodo; hoje: string }) {
  const navega = estado.tipo !== "tudo" && estado.tipo !== "livre";
  return (
    <div className="space-y-3 border-b pb-3">
      <nav aria-label="Telas do painel" className="flex flex-wrap gap-1 print:hidden">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            href={endereco(a.id, estado)}
            aria-current={aba === a.id ? "page" : undefined}
            className={cn(
              "border-b-[3px] px-3 py-1.5 text-sm font-medium whitespace-nowrap",
              aba === a.id ? "border-primary font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {a.rotulo}
          </Link>
        ))}
      </nav>
      {aba !== "pendencias" && <p className="hidden text-sm print:block">Período: {periodo.rotulo}</p>}
      {aba !== "pendencias" && (
        <div role="group" aria-label="Período" className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Ver os números de:</span>
            <div className="flex flex-wrap gap-0.5 rounded-lg border bg-card p-0.5">
              {TIPOS_PERIODO.map((t) => (
                <Link
                  key={t.id}
                  href={endereco(aba, { tipo: t.id, passo: 0, de: periodo.de, ate: periodo.ate })}
                  scroll={false}
                  aria-current={estado.tipo === t.id ? "true" : undefined}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[13px]",
                    estado.tipo === t.id ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted",
                  )}
                >
                  {t.rotulo}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">Mostrando:</span>
            {navega && (
              <Seta rotulo="Período anterior" href={periodo.de > INICIO_DO_HISTORICO ? endereco(aba, { ...estado, passo: estado.passo - 1 }) : null}>‹</Seta>
            )}
            {estado.tipo === "livre" ? (
              <form action="/dashboard" className="flex flex-wrap items-center gap-2 text-sm" key={`${periodo.de}${periodo.ate}`}>
                <input type="hidden" name="aba" value={aba} />
                <input type="hidden" name="periodo" value="livre" />
                <label>De <input type="date" name="de" defaultValue={periodo.de} min={INICIO_DO_HISTORICO} max={hoje} className={CAMPO} /></label>
                <label>Até <input type="date" name="ate" defaultValue={periodo.ate} min={INICIO_DO_HISTORICO} max={hoje} className={CAMPO} /></label>
                <button type="submit" className={cn(CAMPO, "font-medium")}>Ver</button>
              </form>
            ) : (
              <strong className="text-sm">{periodo.rotulo}</strong>
            )}
            {navega && (
              <Seta rotulo="Próximo período" href={estado.passo < 0 ? endereco(aba, { ...estado, passo: estado.passo + 1 }) : null}>›</Seta>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
