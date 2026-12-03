import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PendenciasDaFila } from "../PendenciasDaFila";

describe("PendenciasDaFila", () => {
  it("lista só o que tem pendência, com link", () => {
    render(<PendenciasDaFila respostasAConfirmar={3} enviosSemProcesso={2} semResponsavel={4} vencidas={0} />);
    const lista = screen.getByRole("region", { name: "Pendências da fila" });
    expect(within(lista).getByRole("link", { name: /3 mensagem\(ns\) de fornecedor a confirmar/ })).toHaveAttribute("href", "/cotacoes?aba=confirmar");
    expect(within(lista).getByText(/4/)).toBeInTheDocument();
    expect(within(lista).queryByText(/prazo vencido/)).not.toBeInTheDocument();
  });

  it("sem nenhuma pendência diz isso", () => {
    render(<PendenciasDaFila respostasAConfirmar={0} enviosSemProcesso={0} semResponsavel={0} vencidas={0} />);
    expect(screen.getByText("Nenhuma pendência no momento.")).toBeInTheDocument();
  });
});
