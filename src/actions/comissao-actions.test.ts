import { beforeEach, describe, expect, it, vi } from "vitest";
import { shiftIsoDate } from "@/lib/comissao/datas";
import { getSaoPauloIsoDate } from "@/lib/installation/agenda";
import { addLancamentoAvulsoAction, aprovarDiaAction } from "./comissao-actions";

const mocks = vi.hoisted(() => {
  const returning = vi.fn(async () => [{ userId: "x" }]);
  const insert = vi.fn(() => ({
    values: () => ({ onConflictDoNothing: () => ({ returning }) }),
  }));
  return { insert, calcularFechamentoDia: vi.fn(), requireRole: vi.fn() };
});

vi.mock("@/lib/auth/require-role", () => ({ requireRole: mocks.requireRole }));
vi.mock("@/lib/data/comissao", () => ({
  calcularFechamentoDia: mocks.calcularFechamentoDia,
  diaJaAprovado: vi.fn(),
  servicoAvulsoPorId: vi.fn(),
}));
vi.mock("@/lib/data/comissao-folhas", () => ({ gravarFolhasVao: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ insert: mocks.insert }) }));
vi.mock("@/lib/audit/record-audit-event", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("@/lib/revalidate", () => ({ revalidateOSRoutes: vi.fn() }));

const pedido = { userId: "11111111-1111-4111-8111-111111111111", data: "2026-01-10" };
const fechamento = { linhas: [{ descricao: "BOX F2 × 1", valor: 26 }], total: 26 };

describe("aprovarDiaAction", () => {
  beforeEach(() => {
    mocks.insert.mockClear();
    mocks.requireRole.mockResolvedValue({ userId: "admin", roles: ["admin"] });
  });

  it("recusa o dia com vão sem número de folhas e não grava nada", async () => {
    mocks.calcularFechamentoDia.mockResolvedValue({ fechamento, vaosSemFolhas: 1 });

    const result = await aprovarDiaAction(pedido);

    expect(result).toEqual({
      success: false,
      message: "Há vão sem número de folhas neste dia. Informe as folhas antes de aprovar.",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("aprova o dia sem pendência de folhas", async () => {
    mocks.calcularFechamentoDia.mockResolvedValue({ fechamento, vaosSemFolhas: 0 });

    const result = await aprovarDiaAction(pedido);

    expect(result).toEqual({ success: true });
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });
});

describe("addLancamentoAvulsoAction pelo instalador", () => {
  const instalador = "22222222-2222-4222-8222-222222222222";
  const lancar = (data: string) =>
    addLancamentoAvulsoAction({
      userId: instalador,
      data,
      servicoId: "33333333-3333-4333-8333-333333333333",
      quantidade: 1,
    });

  beforeEach(() => {
    mocks.requireRole.mockResolvedValue({ userId: instalador, roles: ["instalador"] });
  });

  it("recusa um dia que já passou", async () => {
    const ontem = shiftIsoDate(getSaoPauloIsoDate(), -1);
    expect(await lancar(ontem)).toEqual({
      success: false,
      message: "Sem permissão para esta ação",
    });
  });

  it("deixa lançar no dia de hoje", async () => {
    // O serviço não existe no mock: chegar nesta mensagem mostra que a permissão passou.
    expect(await lancar(getSaoPauloIsoDate())).toEqual({
      success: false,
      message: "Serviço avulso não encontrado.",
    });
  });
});
