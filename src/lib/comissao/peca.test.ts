import { describe, expect, it } from "vitest";
import { applyComissaoPeca, valorFolhaSacada } from "./peca";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

const TIPO_BOX = "11111111-1111-4111-8111-111111111111";
const TIPO_SACADA = "22222222-2222-4222-8222-222222222222";

function vao(partial: Partial<MeasurementLineItem>): MeasurementLineItem {
  return {
    id: "vao-1",
    qty: 1,
    largura: 1000,
    altura: 1700,
    ...partial,
  };
}

describe("valorFolhaSacada", () => {
  it("usa 40 até 2100 mm e 70 acima", () => {
    expect(valorFolhaSacada(1700)).toBe("40.00");
    expect(valorFolhaSacada(2100)).toBe("40.00");
    expect(valorFolhaSacada(2600)).toBe("70.00");
  });
});

describe("applyComissaoPeca", () => {
  const tipos = [
    {
      id: TIPO_BOX,
      descricao: "BOX F2",
      valorPeca: "26.00",
      tempo: "2,5 h",
      meta: "4 por dia",
      bonus: "5.00",
    },
    {
      id: TIPO_SACADA,
      descricao: "Sacada",
      valorPeca: null,
      tempo: null,
      meta: null,
      bonus: "5.00",
    },
  ];

  it("copia o preço do tipo para o vão", () => {
    const next = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_BOX }),
      tipos,
    );
    expect(next.comissaoPeca).toEqual({
      descricao: "BOX F2",
      valor: "26.00",
      tempo: "2,5 h",
      meta: "4 por dia",
      bonus: "5.00",
      porFolha: undefined,
    });
  });

  it("calcula a sacada por folha a partir da altura", () => {
    const baixa = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_SACADA, altura: 1700, qty: 12 }),
      tipos,
    );
    const alta = applyComissaoPeca(
      vao({ idTipoEnvidracamento: TIPO_SACADA, altura: 2600 }),
      tipos,
    );
    expect(baixa.comissaoPeca?.valor).toBe("40.00");
    expect(baixa.comissaoPeca?.porFolha).toBe(true);
    expect(alta.comissaoPeca?.valor).toBe("70.00");
  });

  it("mantém o preço já gravado quando o lookup antigo não traz comissão", () => {
    const next = applyComissaoPeca(
      vao({
        idTipoEnvidracamento: TIPO_BOX,
        comissaoPeca: {
          descricao: "BOX F2",
          valor: "26.00",
          bonus: "5.00",
        },
      }),
      [{ id: TIPO_BOX, descricao: "BOX F2" }],
    );
    expect(next.comissaoPeca?.valor).toBe("26.00");
  });
});
