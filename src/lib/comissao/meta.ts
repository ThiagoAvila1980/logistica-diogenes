/** Meta de bônus: quantidade por dia ou por período (manhã e tarde). */

export type MetaPor = "dia" | "periodo";

export type MetaQuantidade = {
  modo: MetaPor;
  quantidade: number;
};

export type MetaCampos = {
  metaQuantidade?: number | null;
  metaPor?: MetaPor | null;
  /** Texto antigo, usado só quando a cópia não tem os campos estruturados. */
  meta?: string | null;
};

/** Lê o texto antigo: "4 por dia", "2 box por período". */
export function parseMetaTexto(meta: string | null | undefined): MetaQuantidade | null {
  if (!meta) return null;
  const match = meta.match(/(\d+)/);
  if (!match) return null;
  const quantidade = Number(match[1]);
  if (!Number.isFinite(quantidade) || quantidade <= 0) return null;
  if (/per[ií]odo/i.test(meta)) return { modo: "periodo", quantidade };
  if (/por\s*dia/i.test(meta)) return { modo: "dia", quantidade };
  return null;
}

export function resolverMeta(campos: MetaCampos): MetaQuantidade | null {
  const quantidade = campos.metaQuantidade;
  if (quantidade != null && Number.isInteger(quantidade) && quantidade > 0 && campos.metaPor) {
    return { modo: campos.metaPor, quantidade };
  }
  return parseMetaTexto(campos.meta);
}

export function formatMeta(
  quantidade: number | null | undefined,
  por: MetaPor | null | undefined,
): string | null {
  if (!quantidade || !por) return null;
  return por === "periodo" ? `${quantidade} por período` : `${quantidade} por dia`;
}

export type MetaFormResult =
  | { ok: true; metaQuantidade: number | null; metaPor: MetaPor | null; meta: string | null }
  | { ok: false; message: string };

/** Campos do formulário de admin. Quantidade vazia significa sem meta. */
export function parseMetaForm(quantidadeRaw: unknown, porRaw: unknown): MetaFormResult {
  const texto = typeof quantidadeRaw === "string" ? quantidadeRaw.trim() : "";
  if (!texto) return { ok: true, metaQuantidade: null, metaPor: null, meta: null };

  const quantidade = Number(texto);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 999) {
    return { ok: false, message: "Informe a meta como um número inteiro" };
  }
  const por: MetaPor = porRaw === "periodo" ? "periodo" : "dia";
  return { ok: true, metaQuantidade: quantidade, metaPor: por, meta: formatMeta(quantidade, por) };
}

export type Periodo = "manha" | "tarde";

const HORA_SP = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Sao_Paulo",
  hour: "numeric",
  hourCycle: "h23",
});

/** Antes do meio-dia (horário de São Paulo) é manhã. */
export function periodoDoHorario(iso: string | null | undefined): Periodo | null {
  if (!iso) return null;
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return null;
  const hora = Number(HORA_SP.format(data));
  return hora < 12 ? "manha" : "tarde";
}

/** A meta fecha quando a quantidade do grupo (dia ou período) chega na meta. */
export function metaAtingida(meta: MetaQuantidade, quantidade: number): boolean {
  return quantidade >= meta.quantidade;
}
