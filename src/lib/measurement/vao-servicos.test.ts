import { describe, expect, it } from "vitest";
import {
  addVaoServico,
  formatVaoServicoLabel,
  removeVaoServico,
  setVaoServicoQuantidade,
} from "./vao-servicos";

const mola = {
  id: "11111111-1111-4111-8111-111111111111",
  descricao: "Mola",
  valor: "50.00",
  tempo: "2,5 h",
  meta: null,
  bonus: null,
};

describe("addVaoServico", () => {
  it("grava a descrição e o valor da hora da medição", () => {
    expect(addVaoServico(undefined, mola)).toEqual([
      {
        servicoId: mola.id,
        quantidade: 1,
        descricao: "Mola",
        valor: "50.00",
        tempo: "2,5 h",
        meta: null,
        metaQuantidade: null,
        metaPor: null,
        bonus: null,
      },
    ]);
  });

  it("soma a quantidade quando o serviço já está no vão", () => {
    const current = addVaoServico(undefined, mola);
    const next = addVaoServico(current, { ...mola, valor: "80.00" });
    expect(next).toHaveLength(1);
    expect(next[0]?.quantidade).toBe(2);
    expect(next[0]?.valor).toBe("50.00");
  });
});

describe("setVaoServicoQuantidade / removeVaoServico", () => {
  it("ajusta e remove", () => {
    const current = addVaoServico(undefined, mola);
    expect(setVaoServicoQuantidade(current, mola.id, 3)[0]?.quantidade).toBe(3);
    expect(setVaoServicoQuantidade(current, mola.id, 0)[0]?.quantidade).toBe(1);
    expect(removeVaoServico(current, mola.id)).toBeUndefined();
  });
});

describe("formatVaoServicoLabel", () => {
  it("omite a quantidade quando é uma peça", () => {
    expect(formatVaoServicoLabel({ descricao: "Mola", quantidade: 1 })).toBe(
      "Mola",
    );
    expect(formatVaoServicoLabel({ descricao: "Mola", quantidade: 2 })).toBe(
      "Mola × 2",
    );
  });
});
