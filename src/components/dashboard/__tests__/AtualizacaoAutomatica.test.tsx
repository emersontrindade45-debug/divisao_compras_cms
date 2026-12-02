import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AtualizacaoAutomatica, INTERVALO_ATUALIZACAO_MS } from "../AtualizacaoAutomatica";

const refresh = vi.fn();
const router = { refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("AtualizacaoAutomatica", () => {
  let visibilidade: DocumentVisibilityState = "visible";
  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    visibilidade = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibilidade);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("atualiza a cada intervalo com a aba visível e para ao sair da página", () => {
    const { unmount } = render(<AtualizacaoAutomatica />);
    vi.advanceTimersByTime(INTERVALO_ATUALIZACAO_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVALO_ATUALIZACAO_MS);
    expect(refresh).toHaveBeenCalledTimes(2);
    unmount();
    vi.advanceTimersByTime(INTERVALO_ATUALIZACAO_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("aba escondida não consulta; ao voltar, atualiza na hora", () => {
    render(<AtualizacaoAutomatica />);
    visibilidade = "hidden";
    vi.advanceTimersByTime(INTERVALO_ATUALIZACAO_MS * 3);
    expect(refresh).not.toHaveBeenCalled();
    visibilidade = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
