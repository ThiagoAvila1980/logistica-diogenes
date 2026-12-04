export type LookupOption = {
  id: string;
  descricao: string;
  /** URL persistida no storage (tipos de envidraçamento com foto de referência). */
  imagemUrl?: string | null;
  /** Multiplicador de pontuação por vão (tipos de envidraçamento). */
  dificuldade?: number;
  /** Comissão da peça. Ausente em caches antigos do tipo. */
  valorPeca?: string | null;
  /** "folha" quando o valor é por folha (sacada, Porta Max). */
  cobranca?: "peca" | "folha";
  /** Valor da folha alta (2600). */
  valorFolhaAlta?: string | null;
  tempo?: string | null;
  meta?: string | null;
  metaQuantidade?: number | null;
  metaPor?: "dia" | "periodo" | null;
  bonus?: string | null;
};

export type ServicoVaoCatalogo = {
  id: string;
  descricao: string;
  valor: string;
  tempo?: string | null;
  meta?: string | null;
  metaQuantidade?: number | null;
  metaPor?: "dia" | "periodo" | null;
  bonus?: string | null;
};

export type MeasurementLookups = {
  cores: LookupOption[];
  tipoVidro: LookupOption[];
  tipoEnvidracamento: LookupOption[];
  ambientes: LookupOption[];
  /** Serviços com escopo "no vão". Ausente em caches antigos. */
  servicosVao?: ServicoVaoCatalogo[];
};

export function resolveLookupLabel(
  options: LookupOption[],
  id: string | null | undefined,
): string | null {
  if (!id) return null;
  return options.find((o) => o.id === id)?.descricao ?? null;
}
