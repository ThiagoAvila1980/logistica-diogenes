import type { LookupOption } from "@/lib/data/lookup-types";
import type { ComissaoPeca, MeasurementLineItem } from "@/lib/workflow/schemas";

/** Entre a sacada baixa (~1700) e a alta (~2600). */
export const SACADA_ALTURA_CORTE_MM = 2100;

export function isTipoSacada(descricao: string): boolean {
  return /sacada/i.test(descricao);
}

export function valorFolhaSacada(alturaMm: number): "40.00" | "70.00" {
  return Number.isFinite(alturaMm) && alturaMm > SACADA_ALTURA_CORTE_MM
    ? "70.00"
    : "40.00";
}

function texto(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;
  return value;
}

/**
 * Copia o preço do tipo para o vão. A sacada não tem preço único:
 * a folha vale R$ 40 até 2100 mm e R$ 70 acima disso.
 * Campo ausente no lookup (cache antigo) preserva o que já estava gravado.
 */
export function applyComissaoPeca(
  item: MeasurementLineItem,
  tipos: readonly LookupOption[],
): MeasurementLineItem {
  if (!item.idTipoEnvidracamento) {
    return item.comissaoPeca ? { ...item, comissaoPeca: undefined } : item;
  }

  const tipo = tipos.find((option) => option.id === item.idTipoEnvidracamento);
  if (!tipo) return item;

  const sacada = isTipoSacada(tipo.descricao);
  const anterior = item.comissaoPeca;
  const comissaoPeca: ComissaoPeca = {
    descricao: tipo.descricao,
    valor: sacada
      ? valorFolhaSacada(item.altura)
      : tipo.valorPeca !== undefined
        ? texto(tipo.valorPeca)
        : (anterior?.valor ?? null),
    tempo: tipo.tempo !== undefined ? texto(tipo.tempo) : (anterior?.tempo ?? null),
    meta: tipo.meta !== undefined ? texto(tipo.meta) : (anterior?.meta ?? null),
    bonus: tipo.bonus !== undefined ? texto(tipo.bonus) : (anterior?.bonus ?? null),
    porFolha: sacada || undefined,
  };

  return { ...item, comissaoPeca };
}
