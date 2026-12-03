/** Regras de meta e de lançamento avulso da comissão do instalador. */

export function centsFromReais(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function reaisFromCents(cents: number): number {
  return cents / 100;
}

export type MetaQuantidade = {
  modo: "dia" | "periodo";
  quantidade: number;
};

/** "4 por dia" paga uma vez. "2 box por período" paga a cada grupo completo. */
export function parseMetaQuantidade(
  meta: string | null | undefined,
): MetaQuantidade | null {
  if (!meta) return null;
  const match = meta.match(/(\d+)/);
  if (!match) return null;
  const quantidade = Number(match[1]);
  if (!Number.isFinite(quantidade) || quantidade <= 0) return null;
  if (/per[ií]odo/i.test(meta)) return { modo: "periodo", quantidade };
  if (/por\s*dia/i.test(meta)) return { modo: "dia", quantidade };
  return null;
}

export function bonusPorMeta(
  meta: MetaQuantidade,
  quantidade: number,
  bonusCentavos: number,
): number {
  if (bonusCentavos <= 0) return 0;
  if (meta.modo === "dia") {
    return quantidade >= meta.quantidade ? bonusCentavos : 0;
  }
  return Math.floor(quantidade / meta.quantidade) * bonusCentavos;
}

export function metaAtingida(meta: MetaQuantidade, quantidade: number): boolean {
  if (meta.modo === "dia") return quantidade >= meta.quantidade;
  return Math.floor(quantidade / meta.quantidade) > 0;
}

export function isCorridaComVidro(descricao: string): boolean {
  return descricao.includes("+") && /vidro/i.test(descricao);
}

export function isAssistenciaTerceiro(descricao: string): boolean {
  return /assist/i.test(descricao) && /terceiro|novo/i.test(descricao);
}

export function isDeslocamentoCarro(descricao: string): boolean {
  return /deslocamento/i.test(descricao) && /carro/i.test(descricao);
}

export function isEspelho(descricao: string): boolean {
  return /espelho/i.test(descricao);
}

export type CampoAvulso = "pecas" | "horas" | "quantidade";

export function campoAvulso(descricao: string): CampoAvulso {
  if (isCorridaComVidro(descricao)) return "pecas";
  if (isAssistenciaTerceiro(descricao)) return "horas";
  return "quantidade";
}

export function valorAvulsoCentavos(input: {
  descricao: string;
  valor: string | null;
  bonus: string | null;
  quantidade: number;
  horas: number | null;
}): number {
  const valor = centsFromReais(input.valor);
  const bonus = centsFromReais(input.bonus);
  const quantidade = Math.max(1, Math.trunc(input.quantidade) || 1);

  if (isCorridaComVidro(input.descricao)) {
    return valor + bonus * quantidade;
  }

  if (isAssistenciaTerceiro(input.descricao)) {
    const horas = input.horas == null || input.horas <= 0 ? 2 : input.horas;
    const extras = Math.max(0, Math.ceil(horas) - 2);
    return valor + bonus * extras;
  }

  return valor * quantidade;
}
