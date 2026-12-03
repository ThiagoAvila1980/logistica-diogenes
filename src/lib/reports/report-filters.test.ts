import { describe, expect, it } from "vitest";
import {
  DEFAULT_BACKLOG_REPORT_FILTERS,
  DEFAULT_STAGE_ORDER_REPORT_FILTERS,
  filterBacklogRows,
  filterKanbanOrdersForReport,
} from "@/lib/reports/report-filters";
import type { KanbanOrderItem } from "@/lib/data/kanban-types";

function order(overrides: Partial<KanbanOrderItem>): KanbanOrderItem {
  return {
    id: "parcial",
    number: "OS-2026-00939",
    budgetReference: null,
    status: "concluido",
    type: "final",
    measurementStatus: "medida",
    clientName: "Artheo",
    priority: "normal",
    scheduledDate: null,
    updatedAt: new Date(),
    hasMeasurement: true,
    pedidoStatus: "sem_pedido",
    cuttingSteps: null,
    transportSteps: null,
    installationSteps: {
      instalacaoEstruturalFeita: true,
      instalacaoVidrosFeita: true,
      instalacaoAcabamentoFeito: true,
      todosVaosConcluidos: true,
    },
    hasUnsentMeasurementVaos: true,
    ...overrides,
  };
}

describe("filtro de etapa dos relatórios", () => {
  it("inclui na medição a OS com vão ainda não enviado ao corte", () => {
    const filtered = filterKanbanOrdersForReport(
      [order({}), order({ id: "fechada", hasUnsentMeasurementVaos: false })],
      { ...DEFAULT_STAGE_ORDER_REPORT_FILTERS, stage: "medicao" },
    );

    expect(filtered.map((item) => item.id)).toEqual(["parcial"]);
  });

  it("inclui no backlog a fase de medição mesmo com a fase principal concluída", () => {
    const filtered = filterBacklogRows(
      [
        {
          displayNumber: "939/2026",
          clientName: "Artheo",
          priority: "normal",
          phaseId: "concluidos",
          phaseIds: ["medicao", "concluidos"],
          slaStatus: "ok" as const,
          enteredStageAt: new Date("2026-10-01"),
        },
      ],
      { ...DEFAULT_BACKLOG_REPORT_FILTERS, stage: "medicao" },
    );

    expect(filtered).toHaveLength(1);
  });
});
