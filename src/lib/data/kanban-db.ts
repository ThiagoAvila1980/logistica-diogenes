import { desc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { measurements, pedidos, transportLogs } from "@/db/schema";
import {
  hasMeasurementItems,
  measurementClientName,
  resolvedBudgetReference,
} from "@/lib/data/order-measurement-join";
import { derivePedidoStatus } from "@/lib/pedido/pedido-status";
import { findActiveCortador } from "@/lib/performance/scoring";
import { collectDriverIdsFromMeasurementItems } from "@/lib/logistics/transport-driver-access";
import { collectInstallerIdsFromMeasurementItems } from "@/lib/installation/installation-installer-access";
import {
  namesFromIds,
  resolveUserNamesByIds,
} from "@/lib/workflow/professional-names";
import {
  aggregateCuttingStepsFromItems,
  aggregateTransportStepsFromItems,
  aggregateInstallationStepsFromItems,
  aggregateAllVaosInstallationConcluded,
  hasPendingCuttingWorkOnItems,
  hasPendingLogisticsWorkOnItems,
  hasRemainingUnsentMeasurementItems,
  selectCuttingLineItems,
} from "@/lib/workflow/aggregates";
import { loadEspelhoTipoIds } from "@/lib/data/espelho-tipos";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";
import type { KanbanOrderItem } from "./kanban";

const TRANSPORT_STATUSES = new Set([
  "transporte_perfil",
  "transporte_estrutural",
  "transporte_perfis_total",
  "transporte_acessorios",
  "transporte_levar_vidro",
]);

const INSTALLATION_STATUSES = new Set([
  "instalacao_estrutural",
  "instalacao_vidros",
  "concluido",
]);

export async function listKanbanOrdersDb(): Promise<KanbanOrderItem[]> {
  const db = getDb();
  // Fonte única de verdade: os agregados por etapa são derivados do JSONB
  // `items` (mantido pelo fluxo por-vão), com as MESMAS funções usadas nas
  // telas de detalhe — evitando a divergência com as colunas de log, que não
  // eram atualizadas pelo fluxo operacional.
  const rows = await db
    .select({
      id: measurements.id,
      number: measurements.number,
      budgetReference: resolvedBudgetReference,
      status: measurements.etapa,
      type: measurements.type,
      measurementStatus: measurements.status,
      clientName: measurementClientName,
      priority: measurements.priority,
      scheduledDate: measurements.scheduledDate,
      updatedAt: measurements.updatedAt,
      assignedUserId: measurements.assignedUserId,
      hasMeasurement: hasMeasurementItems,
      pedidoFeito: pedidos.pedidoFeito,
      pedidoRecebido: pedidos.pedidoRecebido,
      items: measurements.items,
    })
    .from(measurements)
    .leftJoin(pedidos, eq(pedidos.idMedicao, measurements.id))
    // Vale para o quadro e para os relatórios: OS arquivada fica de fora até
    // ser desarquivada.
    .where(isNull(measurements.archivedAt))
    .orderBy(desc(measurements.updatedAt));

  const osIds = rows.map((row) => row.id);
  const transportRows =
    osIds.length > 0
      ? await db
          .select({
            idMedicao: transportLogs.idMedicao,
            driverId: transportLogs.driverId,
          })
          .from(transportLogs)
          .where(inArray(transportLogs.idMedicao, osIds))
      : [];
  const logDriverByOs = Object.fromEntries(
    transportRows.map((row) => [row.idMedicao, row.driverId]),
  );

  const cutterId = await findActiveCortador(db);
  const userIds = new Set<string>();
  if (cutterId) userIds.add(cutterId);

  for (const row of rows) {
    const items = (row.items as MeasurementLineItem[] | null) ?? [];
    for (const id of collectDriverIdsFromMeasurementItems(items)) {
      userIds.add(id);
    }
    for (const id of collectInstallerIdsFromMeasurementItems(items)) {
      userIds.add(id);
    }
    if (row.assignedUserId) userIds.add(row.assignedUserId);
    const logDriverId = logDriverByOs[row.id];
    if (logDriverId) userIds.add(logDriverId);
  }

  const nameById = await resolveUserNamesByIds([...userIds]);
  const espelhoTipoIds = await loadEspelhoTipoIds();

  return rows.map((r) => {
    const isCortePhase =
      r.status === "cortes" ||
      r.status === "embalagem" ||
      r.status === "acessorios_plano";

    const isTransportPhase = TRANSPORT_STATUSES.has(r.status);
    const isInstallationPhase = INSTALLATION_STATUSES.has(r.status);

    const items = (r.items as MeasurementLineItem[] | null) ?? [];

    // Espelha a regra da tela de produção: se há vãos marcados para corte,
    // o agregado considera apenas esses; senão, todos os vãos.
    const cuttingItems = selectCuttingLineItems(items);
    const cuttingAggregate = aggregateCuttingStepsFromItems(
      cuttingItems,
      espelhoTipoIds,
    );

    const cuttingStepsData = {
      corte: cuttingAggregate.corteFeito,
      embalagem: cuttingAggregate.embalagemFeita,
      acessorios: cuttingAggregate.acessoriosFeitos,
      vidros: cuttingAggregate.vidrosFeitos,
    };

    const hasPendingCutting = hasPendingCuttingWorkOnItems(
      cuttingItems,
      espelhoTipoIds,
    );

    const transportStepsData = aggregateTransportStepsFromItems(
      items,
      espelhoTipoIds,
    );

    const hasFirstTransportDelivery =
      isTransportPhase && transportStepsData.levarPerfilEstrutural;
    const hasSentToInstallation = items.some(
      (item) => item.installationProgress !== undefined,
    );

    const installationStepsData = {
      ...aggregateInstallationStepsFromItems(items, espelhoTipoIds),
      todosVaosConcluidos: aggregateAllVaosInstallationConcluded(items),
    };

    const pendingLogistics = hasPendingLogisticsWorkOnItems(
      items,
      espelhoTipoIds,
    );

    const showCutting =
      isCortePhase ||
      ((isTransportPhase || isInstallationPhase) && hasPendingCutting);
    const showTransport = isTransportPhase || pendingLogistics;
    const showInstallationColumn =
      isInstallationPhase || hasFirstTransportDelivery || hasSentToInstallation;

    const driverIds = [
      ...collectDriverIdsFromMeasurementItems(items),
      logDriverByOs[r.id],
    ];
    const installerIdsFromItems = collectInstallerIdsFromMeasurementItems(items);
    const installerIds =
      installerIdsFromItems.length > 0
        ? installerIdsFromItems
        : r.assignedUserId
          ? [r.assignedUserId]
          : [];

    return {
      id: r.id,
      number: r.number,
      budgetReference: r.budgetReference,
      status: r.status,
      type: r.type,
      measurementStatus: r.measurementStatus,
      clientName: r.clientName,
      priority: r.priority,
      scheduledDate: r.scheduledDate,
      updatedAt: r.updatedAt,
      hasMeasurement: Boolean(r.hasMeasurement),
      pedidoStatus: derivePedidoStatus(
        r.pedidoFeito == null
          ? null
          : { pedidoFeito: r.pedidoFeito, pedidoRecebido: r.pedidoRecebido ?? false },
      ),
      cuttingSteps: showCutting ? cuttingStepsData : null,
      transportSteps: showTransport ? transportStepsData : null,
      installationSteps:
        isInstallationPhase || hasFirstTransportDelivery || hasSentToInstallation
          ? installationStepsData
          : null,
      cutterName: showCutting
        ? cutterId
          ? (nameById.get(cutterId) ?? null)
          : null
        : null,
      professionalNames: showTransport
        ? namesFromIds(driverIds, nameById)
        : showInstallationColumn
          ? namesFromIds(installerIds, nameById)
          : null,
      installerNames: showInstallationColumn
        ? namesFromIds(installerIds, nameById)
        : null,
      hasUnsentMeasurementVaos: hasRemainingUnsentMeasurementItems(items),
    };
  });
}
