import type {
  OsStatus,
  MeasurementDbStatus,
  MeasurementDbType,
} from "@/db/schema";
import type { PedidoStatus } from "@/lib/pedido/pedido-status";

export type CuttingSteps = {
  corte: boolean;
  embalagem: boolean;
  acessorios: boolean;
  vidros: boolean;
};

export type TransportKanbanSteps = {
  levarPerfilEstrutural: boolean;
  levarPerfilTotal: boolean;
  levarAcessorios: boolean;
  levarVidros: boolean;
  transporteConcluido: boolean;
};

export type InstallationKanbanSteps = {
  instalacaoEstruturalFeita: boolean;
  instalacaoVidrosFeita: boolean;
  instalacaoAcabamentoFeito: boolean;
  todosVaosConcluidos: boolean;
};

export type KanbanOrderItem = {
  id: string;
  number: string;
  budgetReference: string | null;
  status: OsStatus;
  type: MeasurementDbType;
  measurementStatus: MeasurementDbStatus;
  clientName: string;
  priority: "normal" | "alta" | "urgente";
  scheduledDate: Date | null;
  /** Momento em que a medição entrou na etapa atual (proxy para tempo na coluna) */
  updatedAt: Date;
  /** true quando o medidor já registrou itens de medição (items não vazio). */
  hasMeasurement: boolean;
  /** Status do pedido de material (somente relevante para medições final). */
  pedidoStatus: PedidoStatus;
  /** Presente quando a medição está no plano de corte */
  cuttingSteps: CuttingSteps | null;
  /** Presente quando a medição está em fase de transporte */
  transportSteps: TransportKanbanSteps | null;
  /** Presente quando a medição está em fase de instalação */
  installationSteps: InstallationKanbanSteps | null;
  /** Cortador ativo — coluna plano de corte */
  cutterName?: string | null;
  /** Motorista(s) ou instalador(es) — vírgula se houver mais de um */
  professionalNames?: string | null;
  /** Instalador(es) quando o card também aparece na coluna de instalação */
  installerNames?: string | null;
  /**
   * Há envio parcial ao corte: pelo menos um vão segue editável na medição.
   * Mantém a OS na fase Medição dos relatórios e do kanban.
   */
  hasUnsentMeasurementVaos?: boolean;
};

/** Restaura `Date` após serialização de Server Actions. */
export function reviveKanbanOrders(
  orders: KanbanOrderItem[],
): KanbanOrderItem[] {
  return orders.map((order) => ({
    ...order,
    scheduledDate: order.scheduledDate
      ? new Date(order.scheduledDate)
      : null,
    updatedAt: new Date(order.updatedAt),
  }));
}
