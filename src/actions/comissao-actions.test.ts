import { beforeEach, describe, expect, it, vi } from "vitest";
import { aprovarDiaAction } from "./comissao-actions";

const mocks = vi.hoisted(() => {
  const returning = vi.fn(async () => [{ userId: "x" }]);
  const insert = vi.fn(() => ({
    values: () => ({ onConflictDoNothing: () => ({ returning }) }),
  }));
  return { insert, calcularFechamentoDia: vi.fn() };
});

vi.mock("@/lib/auth/require-role", () => ({
  requireRole: async () => ({ userId: "admin", roles: ["admin"] }),
}));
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
