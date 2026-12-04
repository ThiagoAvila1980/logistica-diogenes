import { describe, expect, it } from "vitest";
import { applyComissaoPeca, applyServicosCatalogo, vaoSemFolhas } from "./peca";
import type { LookupOption } from "@/lib/data/lookup-types";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

const TIPO_BOX = "11111111-1111-4111-8111-111111111111";
const TIPO_SACADA = "22222222-2222-4222-8222-222222222222";
const TIPO_PORTA_MAX = "33333333-3333-4333-8333-333333333333";

function vao(partial: Partial<MeasurementLineItem>): MeasurementLineItem {
  return {
    id: "vao-1",
    qty: 1,
    largura: 1000,
    altura: 1700,
    ...partial,
  };
}

const tipos: LookupOption[] = [
  {
    id: TIPO_BOX,
    descricao: "BOX F2",
    valorPeca: "26.00",
    cobranca: "peca",
    valorFolhaAlta: null,
    tempo: "2,5 h",
    meta: "4 por dia",
    metaQuantidade: 4,
    metaPor: "dia",
    bonus: "5.00",
  },
  {
    id: TIPO_SACADA,
    descricao: "Sacada",
    valorPeca: "40.00",
    cobranca: "folha",
    valorFolhaAlta: "70.00",
    tempo: null,
    meta: null,
    metaQuantidade: null,
    metaPor: null,
    bonus: null,
  },
  {
    id: TIPO_PORTA_MAX,
    descricao: "Porta sistema deslizante",
    valorPeca: "80.00",
    cobranca: "folha",
    valorFolhaAlta: null,
    tempo: null,
    meta: "4 por dia",
    metaQuantidade: 4,
    metaPor: "dia",
    bonus: "10.00",
  },
];

describe("applyComissaoPeca", () => {
  it("copia o preço e a meta do tipo para o vão", () => {
    const next = applyComissaoPeca(vao({ idTipoEnvidracamento: TIPO_BOX }), tipos);
    expect(next.comissaoPeca).toEqual({
      descricao: "BOX F2",
      valor: "26.00",
      tempo: "2,5 h",
      meta: "4 por dia",
      metaQuantidade: 4,
      metaPor: "dia",
      bonus: "5.00",
      porFolha: undefined,
    });
  });

  it("a sacada usa a altura escolhida pelo medidor, não a medida", () => {
    const baixa = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_SACADA, altura: 2500, folhas: 12 }),
      tipos,
    );
    const alta = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_SACADA, altura: 1800, folhas: 12, alturaFolha: "2600" }),
      tipos,
    );
    expect(baixa.comissaoPeca?.valor).toBe("40.00");
    expect(baixa.comissaoPeca?.porFolha).toBe(true);
    expect(baixa.alturaFolha).toBe("1700");
    expect(baixa.folhas).toBe(12);
    expect(alta.comissaoPeca?.valor).toBe("70.00");
  });

  it("Porta Max cobra por folha e não usa altura", () => {
    const next = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_PORTA_MAX, folhas: 4, alturaFolha: "2600" }),
      tipos,
    );
    expect(next.comissaoPeca?.valor).toBe("80.00");
    expect(next.comissaoPeca?.porFolha).toBe(true);
    expect(next.alturaFolha).toBeUndefined();
  });

  it("limpa folhas ao trocar para um tipo por peça", () => {
    const next = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_BOX, folhas: 7, alturaFolha: "1700" }),
      tipos,
    );
    expect(next.folhas).toBeUndefined();
    expect(next.alturaFolha).toBeUndefined();
  });

  it("mantém o preço já gravado quando o lookup antigo não traz comissão", () => {
    const next = applyComissaoPeca(
      vao({
        idTipoEnvidracamento: TIPO_BOX,
        comissaoPeca: { descricao: "BOX F2", valor: "26.00", bonus: "5.00" },
      }),
      [{ id: TIPO_BOX, descricao: "BOX F2" }],
    );
    expect(next.comissaoPeca?.valor).toBe("26.00");
  });
});

describe("vaoSemFolhas", () => {
  it("exige folhas só nos tipos por folha", () => {
    expect(vaoSemFolhas(vao({ idTipoEnvidracamento: TIPO_SACADA }), tipos)).toBe(true);
    expect(vaoSemFolhas(vao({ idTipoEnvidracamento: TIPO_SACADA, folhas: 7 }), tipos)).toBe(false);
    expect(vaoSemFolhas(vao({ idTipoEnvidracamento: TIPO_BOX }), tipos)).toBe(false);
  });
});

describe("applyServicosCatalogo", () => {
  it("troca o preço enviado pelo navegador pelo do catálogo", () => {
    const next = applyServicosCatalogo(
      vao({
        servicos: [
          {
            servicoId: "44444444-4444-4444-8444-444444444444",
            descricao: "Mola",
            valor: "999.00",
            quantidade: 2,
          },
        ],
      }),
      [{ id: "44444444-4444-4444-8444-444444444444", descricao: "Mola", valor: "50.00" }],
    );
    expect(next.servicos?.[0]?.valor).toBe("50.00");
    expect(next.servicos?.[0]?.quantidade).toBe(2);
  });
});
