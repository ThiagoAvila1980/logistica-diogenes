/** Folhas informadas depois da medição, em vãos medidos antes de ela pedir esse dado. */

import type { LookupOption } from "@/lib/data/lookup-types";
import type { AlturaFolha, MeasurementLineItem } from "@/lib/workflow/schemas";
import { applyComissaoPeca, tipoCobraPorFolha, tipoTemFolhaAlta, vaoSemFolhas } from "./peca";

export type InformarFolhasResult =
  | { ok: true; item: MeasurementLineItem }
  | { ok: false; message: string };

/**
 * Preenche as folhas e refaz a cópia do preço com o catálogo atual: o vão antigo
 * pode estar gravado "por peça" (Porta Max) ou com o valor escolhido pela altura
 * medida (sacada).
 */
export function informarFolhas(
  item: MeasurementLineItem,
  dados: { folhas: number; alturaFolha?: AlturaFolha },
  tipos: readonly LookupOption[],
): InformarFolhasResult {
  const tipo = tipos.find((option) => option.id === item.idTipoEnvidracamento);
  if (!tipoCobraPorFolha(tipo)) {
    return { ok: false, message: "Este vão não é cobrado por folha." };
  }
  if (!vaoSemFolhas(item, tipos)) {
    return { ok: false, message: "Este vão já tem o número de folhas." };
  }

  const temAlta = tipoTemFolhaAlta(tipo);
  if (temAlta && !dados.alturaFolha) {
    return { ok: false, message: "Escolha a altura da folha: 1700 ou 2600." };
  }

  return {
    ok: true,
    item: applyComissaoPeca(
      { ...item, folhas: dados.folhas, alturaFolha: temAlta ? dados.alturaFolha : undefined },
      tipos,
    ),
  };
}
