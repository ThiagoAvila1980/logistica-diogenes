import { getSaoPauloIsoDate } from "@/lib/installation/agenda";
import type { ItemInstallationProgress, MeasurementLineItem } from "@/lib/workflow/schemas";
import type { ComissaoOrigem } from "./fechar";
import { periodoDoHorario } from "./meta";

export function diaPagamentoVao(
  progress: Pick<
    ItemInstallationProgress,
    "concluido" | "concluidoEm" | "scheduledInstallationDate" | "installerId"
  > | null | undefined,
): string | null {
  if (!progress?.concluido) return null;
  if (progress.concluidoEm) {
    const data = new Date(progress.concluidoEm);
    if (!Number.isNaN(data.getTime())) return getSaoPauloIsoDate(data);
  }
  return progress.scheduledInstallationDate ?? null;
}

export function vaoContaNoDia(
  progress: Pick<
    ItemInstallationProgress,
    "concluido" | "concluidoEm" | "scheduledInstallationDate" | "installerId"
  > | null | undefined,
  dia: string,
  installerId: string,
): boolean {
  if (!progress?.installerId || progress.installerId !== installerId) return false;
  return diaPagamentoVao(progress) === dia;
}

/** Quantidade paga da peça: folhas nos tipos por folha, vãos nos demais. */
export function quantidadePeca(
  item: Pick<MeasurementLineItem, "qty" | "folhas" | "comissaoPeca">,
): number {
  if (item.comissaoPeca?.porFolha) return item.folhas ?? 0;
  return item.qty;
}

export function origensDoVao(
  item: Pick<
    MeasurementLineItem,
    "qty" | "folhas" | "comissaoPeca" | "servicos" | "installationProgress"
  >,
  detalhe?: string,
): { pecas: ComissaoOrigem[]; servicos: ComissaoOrigem[] } {
  const periodo = periodoDoHorario(item.installationProgress?.concluidoEm);

  const pecas: ComissaoOrigem[] = [];
  const peca = item.comissaoPeca;
  const qtdPeca = quantidadePeca(item);
  if (peca && qtdPeca > 0) {
    pecas.push({
      descricao: peca.descricao,
      detalhe,
      valor: peca.valor ?? null,
      bonus: peca.bonus ?? null,
      meta: peca.meta ?? null,
      metaQuantidade: peca.metaQuantidade ?? null,
      metaPor: peca.metaPor ?? null,
      quantidade: qtdPeca,
      porFolha: peca.porFolha,
      periodo,
    });
  }

  const servicos: ComissaoOrigem[] = [];
  for (const servico of item.servicos ?? []) {
    if (servico.executado !== true) continue;
    servicos.push({
      descricao: servico.descricao,
      detalhe,
      valor: servico.valor,
      bonus: servico.bonus ?? null,
      meta: servico.meta ?? null,
      metaQuantidade: servico.metaQuantidade ?? null,
      metaPor: servico.metaPor ?? null,
      quantidade: servico.quantidade,
      periodo,
    });
  }

  return { pecas, servicos };
}
