import type { ServicoVaoCatalogo } from "@/lib/data/lookup-types";
import type { VaoServico } from "@/lib/workflow/schemas";

export type { ServicoVaoCatalogo };

export function formatVaoServicoLabel(servico: {
  descricao: string;
  quantidade: number;
}): string {
  return servico.quantidade > 1
    ? `${servico.descricao} × ${servico.quantidade}`
    : servico.descricao;
}

export function addVaoServico(
  current: readonly VaoServico[] | undefined,
  option: ServicoVaoCatalogo,
): VaoServico[] {
  const list = [...(current ?? [])];
  const index = list.findIndex((servico) => servico.servicoId === option.id);
  if (index >= 0) {
    const existing = list[index];
    list[index] = {
      ...existing,
      quantidade: Math.min(999, existing.quantidade + 1),
    };
    return list;
  }
  if (list.length >= 20) return list;
  return [
    ...list,
    {
      servicoId: option.id,
      quantidade: 1,
      descricao: option.descricao,
      valor: option.valor,
      tempo: option.tempo ?? null,
      meta: option.meta ?? null,
      metaQuantidade: option.metaQuantidade ?? null,
      metaPor: option.metaPor ?? null,
      bonus: option.bonus ?? null,
    },
  ];
}

export function setVaoServicoQuantidade(
  current: readonly VaoServico[] | undefined,
  servicoId: string,
  quantidade: number,
): VaoServico[] {
  const qty = Math.min(999, Math.max(1, Math.trunc(quantidade)));
  return (current ?? []).map((servico) =>
    servico.servicoId === servicoId ? { ...servico, quantidade: qty } : servico,
  );
}

export function removeVaoServico(
  current: readonly VaoServico[] | undefined,
  servicoId: string,
): VaoServico[] | undefined {
  const next = (current ?? []).filter((servico) => servico.servicoId !== servicoId);
  return next.length > 0 ? next : undefined;
}
