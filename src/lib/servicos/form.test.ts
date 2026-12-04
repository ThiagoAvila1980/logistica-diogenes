import { describe, expect, it } from "vitest";
import { formatReais, parseOptionalReais, parseReais, parseServicoForm } from "./form";

const base = {
  descricao: "Mola",
  valor: "50,00",
  tempo: "2,5 h",
  metaQuantidade: "",
  metaPor: "dia",
  bonus: "",
  escopo: "vao",
};

describe("parseReais", () => {
  it("aceita inteiro, vírgula e milhar", () => {
    expect(parseReais("50")).toBe("50.00");
    expect(parseReais("50,5")).toBe("50.50");
    expect(parseReais("1.234,56")).toBe("1234.56");
    expect(parseReais("25.00")).toBe("25.00");
  });

  it("rejeita vazio e texto", () => {
    expect(parseReais("")).toBeNull();
    expect(parseReais("abc")).toBeNull();
    expect(parseReais("-5")).toBeNull();
  });
});

describe("parseOptionalReais", () => {
  it("aceita vazio e rejeita texto", () => {
    expect(parseOptionalReais("", "o valor por peça")).toEqual({
      ok: true,
      value: null,
    });
    expect(parseOptionalReais("26,00", "o valor por peça")).toEqual({
      ok: true,
      value: "26.00",
    });
    expect(parseOptionalReais("dez", "o bônus").ok).toBe(false);
  });
});

describe("parseServicoForm", () => {
  it("grava serviço do vão com meta e bônus vazios", () => {
    const result = parseServicoForm(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      descricao: "Mola",
      valor: "50.00",
      tempo: "2,5 h",
      meta: null,
      metaQuantidade: null,
      metaPor: null,
      bonus: null,
      escopo: "vao",
      calculo: "unidade",
      adicional: null,
      horasIncluidas: null,
    });
  });

  it("grava a meta como quantidade e janela", () => {
    const result = parseServicoForm({ ...base, metaQuantidade: "4", metaPor: "periodo", bonus: "5" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data).toMatchObject({
      metaQuantidade: 4,
      metaPor: "periodo",
      meta: "4 por período",
    });
    expect(parseServicoForm({ ...base, metaQuantidade: "quatro" }).ok).toBe(false);
  });

  it("grava avulso com valor base e adicional por peça", () => {
    const result = parseServicoForm({
      ...base,
      descricao: "Corrida + vidro",
      valor: "25",
      tempo: "",
      escopo: "avulso",
      calculo: "base_mais_unidade",
      adicional: "5,00",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.calculo).toBe("base_mais_unidade");
    expect(result.data.adicional).toBe("5.00");
    expect(result.data.escopo).toBe("avulso");
    expect(result.data.tempo).toBeNull();
  });

  it("assistência por hora exige adicional e horas incluídas", () => {
    const assistencia = { ...base, escopo: "avulso", calculo: "base_mais_hora", adicional: "10" };
    expect(parseServicoForm({ ...assistencia, horasIncluidas: "2" }).ok).toBe(true);
    expect(parseServicoForm({ ...assistencia, horasIncluidas: "" }).ok).toBe(false);
    expect(parseServicoForm({ ...assistencia, adicional: "", horasIncluidas: "2" }).ok).toBe(false);
  });

  it("serviço no vão só aceita cálculo por unidade", () => {
    expect(parseServicoForm({ ...base, calculo: "base_mais_unidade", adicional: "5" }).ok).toBe(false);
  });

  it("exige descrição, valor e escopo", () => {
    expect(parseServicoForm({ ...base, descricao: " " }).ok).toBe(false);
    expect(parseServicoForm({ ...base, valor: "" }).ok).toBe(false);
    expect(parseServicoForm({ ...base, escopo: "dia" }).ok).toBe(false);
    expect(parseServicoForm({ ...base, bonus: "dez" }).ok).toBe(false);
  });
});

describe("formatReais", () => {
  it("formata em real", () => {
    expect(formatReais("50.00").replace(/\s/g, " ")).toBe("R$ 50,00");
    expect(formatReais(null)).toBe("");
  });
});
