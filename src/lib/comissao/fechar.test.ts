import { describe, expect, it } from "vitest";
import { fecharComissaoDia, type ComissaoOrigem } from "./fechar";
import { origensDoVao, vaoContaNoDia } from "./vao";

function peca(partial: Partial<ComissaoOrigem> & { descricao: string }): ComissaoOrigem {
  return { valor: null, bonus: null, quantidade: 1, ...partial };
}

describe("fecharComissaoDia", () => {
  it("paga a peça e o bônus uma vez ao bater a meta do dia", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        peca({
          descricao: "JANELA DE CORRER 2 FOLHAS",
          valor: "20.00",
          bonus: "5.00",
          metaQuantidade: 5,
          metaPor: "dia",
          quantidade: 5,
        }),
      ],
      servicos: [],
      avulsos: [],
    });

    expect(fechamento.total).toBe(105);
    expect(fechamento.linhas.map((linha) => linha.descricao)).toEqual([
      "JANELA DE CORRER 2 FOLHAS × 5",
      "Bônus JANELA DE CORRER 2 FOLHAS",
    ]);
  });

  it("não paga o bônus abaixo da meta", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        peca({
          descricao: "JANELA DE CORRER 2 FOLHAS",
          valor: "20.00",
          bonus: "5.00",
          metaQuantidade: 5,
          metaPor: "dia",
          quantidade: 2,
        }),
      ],
      servicos: [],
      avulsos: [],
    });
    expect(fechamento.total).toBe(40);
  });

  it("ainda lê a meta em texto das cópias antigas", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        peca({ descricao: "BOX F2", valor: "26.00", bonus: "5.00", meta: "4 por dia", quantidade: 4 }),
      ],
      servicos: [],
      avulsos: [],
    });
    expect(fechamento.total).toBe(109);
  });

  it("meta por período paga o bônus em cada período que fecha", () => {
    const box = {
      descricao: "BOX PADRÃO F1",
      valor: "26.00",
      bonus: "5.00",
      metaQuantidade: 2,
      metaPor: "periodo" as const,
    };
    const doisEDois = fecharComissaoDia({
      pecas: [
        peca({ ...box, quantidade: 2, periodo: "manha" }),
        peca({ ...box, quantidade: 2, periodo: "tarde" }),
      ],
      servicos: [],
      avulsos: [],
    });
    const umEUm = fecharComissaoDia({
      pecas: [
        peca({ ...box, quantidade: 1, periodo: "manha" }),
        peca({ ...box, quantidade: 1, periodo: "tarde" }),
      ],
      servicos: [],
      avulsos: [],
    });

    expect(doisEDois.total).toBe(4 * 26 + 2 * 5);
    expect(doisEDois.linhas.map((linha) => linha.descricao)).toContain("Bônus BOX PADRÃO F1 (manhã)");
    expect(umEUm.total).toBe(52);
  });

  it("paga a sacada por folha, sem bônus automático", () => {
    const fechamento = fecharComissaoDia({
      pecas: [peca({ descricao: "Sacada", valor: "70.00", quantidade: 12, porFolha: true })],
      servicos: [],
      avulsos: [],
    });
    expect(fechamento.total).toBe(840);
    expect(fechamento.linhas.map((linha) => linha.descricao)).toEqual(["Sacada · 12 folhas"]);
  });

  it("Porta Max por folha fecha a meta contando folhas", () => {
    const fechamento = fecharComissaoDia({
      pecas: [
        peca({
          descricao: "Porta sistema deslizante",
          valor: "80.00",
          bonus: "10.00",
          metaQuantidade: 4,
          metaPor: "dia",
          quantidade: 4,
          porFolha: true,
        }),
      ],
      servicos: [],
      avulsos: [],
    });
    expect(fechamento.total).toBe(330);
  });

  it("calcula avulso pelo tipo de cálculo, não pelo nome", () => {
    const fechamento = fecharComissaoDia({
      pecas: [],
      servicos: [],
      avulsos: [
        {
          descricao: "Corrida com vidro",
          valor: "25.00",
          calculo: "base_mais_unidade",
          adicional: "5.00",
          horasIncluidas: null,
          quantidade: 3,
          horas: null,
        },
        {
          descricao: "Assistência a cliente novo",
          valor: "50.00",
          calculo: "base_mais_hora",
          adicional: "10.00",
          horasIncluidas: 2,
          quantidade: 1,
          horas: 4,
        },
        {
          descricao: "Visita",
          valor: "25.00",
          calculo: "unidade",
          adicional: null,
          horasIncluidas: null,
          quantidade: 2,
          horas: null,
        },
      ],
    });
    expect(fechamento.linhas.map((linha) => linha.valor)).toEqual([40, 70, 50]);
    expect(fechamento.total).toBe(160);
  });

  it("soma a corrida só quando o dia teve um único espelho e nada mais", () => {
    const espelho = peca({ descricao: "Espelho Lapidado", valor: "25.00" });
    const unico = fecharComissaoDia({ pecas: [espelho], servicos: [], avulsos: [] });
    const comOutraPeca = fecharComissaoDia({
      pecas: [espelho, peca({ descricao: "BOX F2", valor: "26.00" })],
      servicos: [],
      avulsos: [],
    });
    const comCorridaLancada = fecharComissaoDia({
      pecas: [espelho],
      servicos: [],
      avulsos: [
        {
          descricao: "Corrida (material/vidro)",
          valor: "25.00",
          calculo: "unidade",
          adicional: null,
          horasIncluidas: null,
          quantidade: 1,
          horas: null,
        },
      ],
    });

    expect(unico.total).toBe(50);
    expect(comOutraPeca.total).toBe(51);
    expect(comCorridaLancada.total).toBe(50);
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

  it("marca o período pelo horário de São Paulo da conclusão", () => {
    const manha = origensDoVao({
      qty: 1,
      comissaoPeca: { descricao: "BOX PADRÃO F1", valor: "26.00" },
      installationProgress: {
        estrutural: true,
        vidros: true,
        acabamento: true,
        concluido: true,
        concluidoEm: "2026-03-14T14:59:00.000Z",
      },
    });
    const tarde = origensDoVao({
      qty: 1,
      comissaoPeca: { descricao: "BOX PADRÃO F1", valor: "26.00" },
      installationProgress: {
        estrutural: true,
        vidros: true,
        acabamento: true,
        concluido: true,
        concluidoEm: "2026-03-14T15:00:00.000Z",
      },
    });
    expect(manha.pecas[0]?.periodo).toBe("manha");
    expect(tarde.pecas[0]?.periodo).toBe("tarde");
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
