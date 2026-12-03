import type { KanbanOrderItem } from "@/lib/data/kanban";
import {
  hasPendingCuttingSteps,
  isCuttingPhaseStatus,
  isInstallationPhaseStatus,
  isTransportPhaseStatus,
} from "@/lib/transport-gates";
import { KANBAN_PHASES, getPhaseIdForStatus } from "./column-groups";

const DRAGGABLE_SEP = "::";

export type KanbanPlacedOrder = {
  os: KanbanOrderItem;
  phaseId: string;
  placementKey: string;
  isParallelPlacement: boolean;
};

export function buildKanbanDraggableId(osId: string, phaseId: string): string {
  return `${osId}${DRAGGABLE_SEP}${phaseId}`;
}

export function parseKanbanDraggableId(draggableId: string): {
  osId: string;
  phaseId: string;
} {
  const idx = draggableId.lastIndexOf(DRAGGABLE_SEP);
  if (idx === -1) {
    return { osId: draggableId, phaseId: "" };
  }

  return {
    osId: draggableId.slice(0, idx),
    phaseId: draggableId.slice(idx + DRAGGABLE_SEP.length),
  };
}

function toCuttingStepsGate(os: KanbanOrderItem) {
  if (!os.cuttingSteps) return null;

  return {
    corteFeito: os.cuttingSteps.corte,
    embalagemFeita: os.cuttingSteps.embalagem,
    acessoriosFeitos: os.cuttingSteps.acessorios,
    vidrosFeitos: os.cuttingSteps.vidros,
  };
}

function isTransportKanbanPhaseComplete(os: KanbanOrderItem): boolean {
  return os.transportSteps?.transporteConcluido === true;
}

function isInstallationKanbanPhaseComplete(os: KanbanOrderItem): boolean {
  return os.installationSteps?.todosVaosConcluidos === true;
}

/** Fases em que a OS deve aparecer no kanban (suporta colunas paralelas). */
export function getKanbanPhaseIdsForOrder(os: KanbanOrderItem): string[] {
  const statusPhaseId = getPhaseIdForStatus(os.status);
  const phases = new Set<string>();
  const installationComplete = isInstallationKanbanPhaseComplete(os);

  if (statusPhaseId) {
    const hideTransportColumn =
      statusPhaseId === "transporte" && isTransportKanbanPhaseComplete(os);

    if (!hideTransportColumn) {
      if (statusPhaseId === "instalacao") {
        phases.add(installationComplete ? "concluidos" : "instalacao");
      } else {
        phases.add(statusPhaseId);
      }
    }
  }

  if (os.hasUnsentMeasurementVaos) {
    phases.add("medicao");
  }

  const cutting = toCuttingStepsGate(os);
  if (
    cutting &&
    hasPendingCuttingSteps(cutting) &&
    (isTransportPhaseStatus(os.status) || isInstallationPhaseStatus(os.status))
  ) {
    phases.add("plano_corte");
  }

  if (
    os.transportSteps &&
    !isTransportKanbanPhaseComplete(os) &&
    (isCuttingPhaseStatus(os.status) || isInstallationPhaseStatus(os.status))
  ) {
    phases.add("transporte");
  }

  const transport = os.transportSteps;
  const openedInstallation =
    Boolean(transport?.levarPerfilEstrutural) || os.installationSteps != null;
  if (openedInstallation && isTransportPhaseStatus(os.status)) {
    phases.add(installationComplete ? "concluidos" : "instalacao");
  }

  return [...phases];
}

export function isKanbanParallelPhase(
  os: KanbanOrderItem,
  phaseId: string,
): boolean {
  const statusPhaseId = getPhaseIdForStatus(os.status);
  return statusPhaseId !== null && phaseId !== statusPhaseId;
}

/** Máximo de cards exibidos na coluna Concluídos do Kanban. */
export const KANBAN_CONCLUDED_COLUMN_LIMIT = 15;

function compareKanbanOrdersByRecency(
  a: KanbanOrderItem,
  b: KanbanOrderItem,
): number {
  return b.updatedAt.getTime() - a.updatedAt.getTime();
}

function limitConcludedColumn(
  grouped: Record<string, KanbanPlacedOrder[]>,
): void {
  const concluded = grouped.concluidos;
  if (!concluded?.length) return;

  grouped.concluidos = [...concluded]
    .sort((a, b) => compareKanbanOrdersByRecency(a.os, b.os))
    .slice(0, KANBAN_CONCLUDED_COLUMN_LIMIT);
}

export function placeKanbanOrders(
  orders: KanbanOrderItem[],
): Record<string, KanbanPlacedOrder[]> {
  const grouped: Record<string, KanbanPlacedOrder[]> = {};
  for (const phase of KANBAN_PHASES) {
    grouped[phase.id] = [];
  }

  for (const os of orders) {
    for (const phaseId of getKanbanPhaseIdsForOrder(os)) {
      if (!grouped[phaseId]) continue;

      grouped[phaseId].push({
        os,
        phaseId,
        placementKey: buildKanbanDraggableId(os.id, phaseId),
        isParallelPlacement: isKanbanParallelPhase(os, phaseId),
      });
    }
  }

  limitConcludedColumn(grouped);

  return grouped;
}

export function orderAppearsInKanbanPhase(
  os: KanbanOrderItem,
  phaseId: string,
): boolean {
  return getKanbanPhaseIdsForOrder(os).includes(phaseId);
}
