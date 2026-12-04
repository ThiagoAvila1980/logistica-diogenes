import { describe, expect, it } from "vitest";
import { fecharComissaoDia } from "./fechar";
import { origensDoVao, vaoContaNoDia } from "./vao";

describe("fecharComissaoDia", () => {
  it("paga a peça e o bônus uma vez ao bater a meta do dia", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        {
          descricao: "JANELA DE CORRER 2 FOLHAS",
          valor: "20.00",
          bonus: "5.00",
          meta: "5 por dia",
          quantidade: 5,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: true,
    });

    expect(fechamento.total).toBe(205);
    expect(fechamento.bateuMeta).toBe(true);
    expect(fechamento.linhas.map((linha) => linha.descricao)).toEqual([
      "JANELA DE CORRER 2 FOLHAS × 5",
      "Bônus JANELA DE CORRER 2 FOLHAS",
      "Deslocamento com carro",
    ]);
  });

  it("não paga o carro quando a meta não fecha", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        {
          descricao: "JANELA DE CORRER 2 FOLHAS",
          valor: "20.00",
          bonus: "5.00",
          meta: "5 por dia",
          quantidade: 2,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: true,
    });
    expect(fechamento.total).toBe(40);
    expect(fechamento.bateuMeta).toBe(false);
  });

  it("paga o bônus de período a cada grupo completo", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        {
          descricao: "BOX PADRÃO F1",
          valor: "26.00",
          bonus: "5.00",
          meta: "2 box por período",
          quantidade: 3,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: false,
    });
    expect(fechamento.total).toBe(83);
  });

  it("soma a sacada por folha e o bônus uma vez", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        {
          descricao: "Sacada",
          valor: "40.00",
          bonus: "5.00",
          meta: null,
          quantidade: 7,
          porFolha: true,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: false,
    });
    expect(fechamento.total).toBe(285);
    expect(fechamento.linhas[0]?.descricao).toBe("Sacada · 7 folhas");
  });

  it("aplica corrida com vidro e assistência por hora", () => {
    const fechamento = fecharComissaoDia({
      pecas: [],
      servicos: [],
      avulsos: [
        {
          descricao: "Corrida + vidro",
          valor: "25.00",
          bonus: "5.00",
          meta: "por peça",
          quantidade: 3,
          horas: null,
        },
        {
          descricao: "Assistência terceiro/novo",
          valor: "50.00",
          bonus: "10.00",
          meta: "cada hora a mais",
          quantidade: 1,
          horas: 4.2,
        },
      ],
      deslocamentoCarro: false,
    });
    expect(fechamento.total).toBe(120);
  });

  it("soma a corrida quando o dia tem um único espelho", () => {
    const unico = fecharComissaoDia({
      pecas: [
        {
          descricao: "Espelho Lapidado",
          valor: "25.00",
          bonus: null,
          meta: null,
          quantidade: 1,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: false,
    });
    const comOutraPeca = fecharComissaoDia({
      pecas: [
        {
          descricao: "Espelho Lapidado",
          valor: "25.00",
          bonus: null,
          meta: null,
          quantidade: 1,
        },
        {
          descricao: "BOX F2",
          valor: "26.00",
          bonus: null,
          meta: null,
          quantidade: 1,
        },
      ],
      servicos: [],
      avulsos: [],
      deslocamentoCarro: false,
    });
    expect(unico.total).toBe(50);
    expect(comOutraPeca.total).toBe(51);
  });
});

describe("origensDoVao", () => {
  it("só paga o serviço confirmado como feito", () => {
    const origens = origensDoVao({
      qty: 2,
      comissaoPeca: { descricao: "BOX F2", valor: "26.00", bonus: "5.00" },
      servicos: [
        {
          servicoId: "11111111-1111-4111-8111-111111111111",
          descricao: "Mola",
          valor: "50.00",
          quantidade: 1,
          executado: false,
        },
        {
          servicoId: "22222222-2222-4222-8222-222222222222",
          descricao: "Veneziana grande (Dom)",
          valor: "50.00",
          quantidade: 1,
        },
        {
          servicoId: "33333333-3333-4333-8333-333333333333",
          descricao: "Tubos 50/50 e 25/50",
          valor: "30.00",
          quantidade: 2,
          executado: true,
        },
      ],
    });
    expect(origens.servicos.map((servico) => servico.descricao)).toEqual(["Tubos 50/50 e 25/50"]);
    expect(origens.pecas[0]?.quantidade).toBe(2);
  });

  it("usa as folhas como quantidade quando a peça é por folha", () => {
    const origens = origensDoVao({
      qty: 1,
      folhas: 12,
      comissaoPeca: { descricao: "Sacada", valor: "40.00", porFolha: true },
    });
    expect(origens.pecas[0]?.quantidade).toBe(12);
  });

  it("não paga a peça por folha sem número de folhas", () => {
    const origens = origensDoVao({
      qty: 1,
      comissaoPeca: { descricao: "Sacada", valor: "40.00", porFolha: true },
    });
    expect(origens.pecas).toEqual([]);
  });
});

describe("vaoContaNoDia", () => {
  it("usa o dia de São Paulo da confirmação", () => {
    expect(
      vaoContaNoDia(
        {
          concluido: true,
          concluidoEm: "2026-03-15T02:30:00.000Z",
          installerId: "instalador-1",
          scheduledInstallationDate: "2026-03-20",
        },
        "2026-03-14",
        "instalador-1",
      ),
    ).toBe(true);
  });

  it("cai na data agendada quando o vão antigo não tem horário de confirmação", () => {
    expect(
      vaoContaNoDia(
        {
          concluido: true,
          installerId: "instalador-1",
          scheduledInstallationDate: "2026-03-14",
        },
        "2026-03-14",
        "instalador-1",
      ),
    ).toBe(true);
  });
});
