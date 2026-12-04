import { describe, expect, it } from "vitest";
import { informarFolhas } from "./folhas";
import { origensDoVao } from "./vao";
import type { LookupOption } from "@/lib/data/lookup-types";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

const TIPO_BOX = "11111111-1111-4111-8111-111111111111";
const TIPO_SACADA = "22222222-2222-4222-8222-222222222222";
const TIPO_PORTA_MAX = "33333333-3333-4333-8333-333333333333";

const tipos: LookupOption[] = [
  { id: TIPO_BOX, descricao: "BOX F2", valorPeca: "26.00", cobranca: "peca" },
  {
    id: TIPO_SACADA,
    descricao: "Sacada Reiki",
    valorPeca: "40.00",
    cobranca: "folha",
    valorFolhaAlta: "70.00",
  },
  { id: TIPO_PORTA_MAX, descricao: "Porta sistema deslizante", valorPeca: "80.00", cobranca: "folha" },
];

function vao(partial: Partial<MeasurementLineItem>): MeasurementLineItem {
  return { id: "vao-1", qty: 1, largura: 3000, altura: 2500, ...partial };
}

function aplicado(result: ReturnType<typeof informarFolhas>): MeasurementLineItem {
  if (!result.ok) throw new Error(result.message);
  return result.item;
}

describe("informarFolhas", () => {
  it("troca a cópia antiga por peça da Porta Max pela cobrança por folha", () => {
    const antigo = vao({
      idTipoEnvidracamento: TIPO_PORTA_MAX,
      comissaoPeca: { descricao: "Porta sistema deslizante", valor: "80.00" },
    });
    const item = aplicado(informarFolhas(antigo, { folhas: 4 }, tipos));

    expect(item.comissaoPeca?.porFolha).toBe(true);
    expect(origensDoVao(item).pecas[0]?.quantidade).toBe(4);
  });

  it("vale a altura escolhida, não o preço gravado pela altura medida", () => {
    const antigo = vao({
      idTipoEnvidracamento: TIPO_SACADA,
      comissaoPeca: { descricao: "Sacada Reiki", valor: "70.00", porFolha: true },
    });
    const item = aplicado(informarFolhas(antigo, { folhas: 12, alturaFolha: "1700" }, tipos));

    expect(item.comissaoPeca?.valor).toBe("40.00");
    expect(item.alturaFolha).toBe("1700");
    expect(origensDoVao(item).pecas[0]?.quantidade).toBe(12);
  });

  it("exige a altura nos tipos com folha alta", () => {
    const result = informarFolhas(vao({ idTipoEnvidracamento: TIPO_SACADA }), { folhas: 7 }, tipos);
    expect(result.ok).toBe(false);
  });

  it("não sobrescreve folhas já informadas", () => {
    const result = informarFolhas(
      vao({ idTipoEnvidracamento: TIPO_PORTA_MAX, folhas: 5 }),
      { folhas: 9 },
      tipos,
    );
    expect(result.ok).toBe(false);
  });

  it("recusa tipo cobrado por peça", () => {
    const result = informarFolhas(vao({ idTipoEnvidracamento: TIPO_BOX }), { folhas: 3 }, tipos);
    expect(result.ok).toBe(false);
  });
});
