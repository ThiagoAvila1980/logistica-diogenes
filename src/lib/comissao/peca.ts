import type { LookupOption, ServicoVaoCatalogo } from "@/lib/data/lookup-types";
import type { ComissaoPeca, MeasurementLineItem } from "@/lib/workflow/schemas";

function texto(value: string | null | undefined): string | null {
  if (value == null || value.trim() === "") return null;
  return value;
}

export function tipoCobraPorFolha(tipo: LookupOption | undefined): boolean {
  return tipo?.cobranca === "folha";
}

/** O tipo tem duas alturas de folha (sacada: 1700 e 2600). */
export function tipoTemFolhaAlta(tipo: LookupOption | undefined): boolean {
  return tipoCobraPorFolha(tipo) && Boolean(texto(tipo?.valorFolhaAlta));
}

/** Valor da folha: o alto só quando o medidor escolheu 2600 e o tipo tem esse valor. */
export function valorDaPeca(
  tipo: LookupOption,
  alturaFolha: MeasurementLineItem["alturaFolha"],
): string | null {
  if (alturaFolha === "2600" && tipoTemFolhaAlta(tipo)) return texto(tipo.valorFolhaAlta);
  return texto(tipo.valorPeca);
}

/**
 * Copia o preço do tipo para o vão e limpa folhas/altura quando o tipo
 * não usa esses campos. Campo ausente no lookup (cache antigo) preserva o
 * que já estava gravado.
 */
export function applyComissaoPeca(
  item: MeasurementLineItem,
  tipos: readonly LookupOption[],
): MeasurementLineItem {
  if (!item.idTipoEnvidracamento) {
    if (!item.comissaoPeca && item.folhas == null && item.alturaFolha == null) return item;
    return { ...item, comissaoPeca: undefined, folhas: undefined, alturaFolha: undefined };
  }

  const tipo = tipos.find((option) => option.id === item.idTipoEnvidracamento);
  if (!tipo) return item;

  const anterior = item.comissaoPeca;
  const cacheAntigo = tipo.valorPeca === undefined;
  const porFolha = cacheAntigo ? Boolean(anterior?.porFolha) : tipoCobraPorFolha(tipo);
  const temAlta = !cacheAntigo && tipoTemFolhaAlta(tipo);

  const comissaoPeca: ComissaoPeca = cacheAntigo
    ? { ...(anterior ?? {}), descricao: tipo.descricao }
    : {
        descricao: tipo.descricao,
        valor: valorDaPeca(tipo, item.alturaFolha),
        tempo: texto(tipo.tempo),
        meta: texto(tipo.meta),
        metaQuantidade: tipo.metaQuantidade ?? null,
        metaPor: tipo.metaPor ?? null,
        bonus: texto(tipo.bonus),
        porFolha: porFolha || undefined,
      };

  return {
    ...item,
    comissaoPeca,
    folhas: porFolha ? item.folhas : undefined,
    alturaFolha: temAlta ? (item.alturaFolha ?? "1700") : cacheAntigo ? item.alturaFolha : undefined,
  };
}

/** Atualiza a cópia de preço dos serviços do vão com o catálogo atual. */
export function applyServicosCatalogo(
  item: MeasurementLineItem,
  catalogo: readonly ServicoVaoCatalogo[],
): MeasurementLineItem {
  if (!item.servicos?.length) return item;
  return {
    ...item,
    servicos: item.servicos.map((servico) => {
      const atual = catalogo.find((option) => option.id === servico.servicoId);
      if (!atual) return servico;
      return {
        ...servico,
        descricao: atual.descricao,
        valor: atual.valor,
        tempo: atual.tempo ?? null,
        meta: atual.meta ?? null,
        metaQuantidade: atual.metaQuantidade ?? null,
        metaPor: atual.metaPor ?? null,
        bonus: atual.bonus ?? null,
      };
    }),
  };
}

/** Tipo cobrado por folha sem número de folhas: a medição não pode ser salva. */
export function vaoSemFolhas(
  item: MeasurementLineItem,
  tipos: readonly LookupOption[],
): boolean {
  const tipo = tipos.find((option) => option.id === item.idTipoEnvidracamento);
  return tipoCobraPorFolha(tipo) && !(item.folhas && item.folhas > 0);
}
