import type { MetaPor, ServicoCalculo, ServicoEscopo } from "@/db/schema";
import { parseMetaForm } from "@/lib/comissao/meta";

export const SERVICO_ESCOPOS = ["vao", "avulso"] as const;

export const SERVICO_CALCULOS = ["unidade", "base_mais_unidade", "base_mais_hora"] as const;

export const SERVICO_CALCULO_LABEL: Record<ServicoCalculo, string> = {
  unidade: "Valor × quantidade",
  base_mais_unidade: "Valor + adicional por peça",
  base_mais_hora: "Valor pelas horas incluídas + adicional por hora a mais",
};

export const SERVICO_ESCOPO_LABEL: Record<ServicoEscopo, string> = {
  vao: "No vão",
  avulso: "Avulso",
};

export type ServicoFormData = {
  id?: string;
  descricao: string;
  valor: string;
  tempo: string | null;
  meta: string | null;
  metaQuantidade: number | null;
  metaPor: MetaPor | null;
  bonus: string | null;
  escopo: ServicoEscopo;
  calculo: ServicoCalculo;
  adicional: string | null;
  horasIncluidas: number | null;
};

export type ServicoFormResult =
  | { ok: true; data: ServicoFormData }
  | { ok: false; message: string };

function emptyToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Vazio vira null. Texto preenchido precisa ser um valor em reais. */
export function parseOptionalReais(
  value: unknown,
  label: string,
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: true, value: null };
  }
  const parsed = parseReais(value);
  if (!parsed) return { ok: false, message: `Informe ${label} em reais` };
  return { ok: true, value: parsed };
}

/** Aceita "50", "50,00" e "1.234,56". Devolve o valor com duas casas para o numeric. */
export function parseReais(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  let normalized = trimmed.replace(/\s/g, "");
  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Number(normalized).toFixed(2);
}

/** Valor para o campo do formulário, sem símbolo. */
export function reaisInputValue(value: string | null | undefined): string {
  if (!value) return "";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  return amount.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatReais(value: string | number | null | undefined): string {
  if (value == null || value === "") return "";
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return "";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

export function parseServicoForm(input: {
  id?: unknown;
  descricao?: unknown;
  valor?: unknown;
  tempo?: unknown;
  metaQuantidade?: unknown;
  metaPor?: unknown;
  bonus?: unknown;
  escopo?: unknown;
  calculo?: unknown;
  adicional?: unknown;
  horasIncluidas?: unknown;
}): ServicoFormResult {
  const descricao =
    typeof input.descricao === "string" ? input.descricao.trim() : "";
  if (descricao.length < 2) {
    return { ok: false, message: "Descrição obrigatória" };
  }
  if (descricao.length > 255) {
    return { ok: false, message: "Descrição muito longa" };
  }

  const valor = parseReais(
    typeof input.valor === "string" ? input.valor : "",
  );
  if (!valor) {
    return { ok: false, message: "Informe o valor em reais" };
  }

  const tempo = emptyToNull(input.tempo);
  if (tempo && tempo.length > 64) {
    return { ok: false, message: "Tempo muito longo" };
  }

  const meta = parseMetaForm(input.metaQuantidade, input.metaPor);
  if (!meta.ok) return { ok: false, message: meta.message };

  const bonusRaw = emptyToNull(input.bonus);
  const bonus = bonusRaw ? parseReais(bonusRaw) : null;
  if (bonusRaw && !bonus) {
    return { ok: false, message: "Informe o bônus em reais" };
  }

  const escopo = input.escopo;
  if (escopo !== "vao" && escopo !== "avulso") {
    return { ok: false, message: "Escolha onde o serviço entra" };
  }

  const calculoRaw = emptyToNull(input.calculo) ?? "unidade";
  if (!(SERVICO_CALCULOS as readonly string[]).includes(calculoRaw)) {
    return { ok: false, message: "Escolha como o valor é calculado" };
  }
  const calculo = calculoRaw as ServicoCalculo;
  if (escopo === "vao" && calculo !== "unidade") {
    return { ok: false, message: "Serviço no vão é cobrado por unidade" };
  }

  let adicional: string | null = null;
  let horasIncluidas: number | null = null;
  if (calculo !== "unidade") {
    adicional = parseReais(typeof input.adicional === "string" ? input.adicional : "");
    if (!adicional) {
      return { ok: false, message: "Informe o adicional em reais" };
    }
  }
  if (calculo === "base_mais_hora") {
    const horasTexto = typeof input.horasIncluidas === "string" ? input.horasIncluidas.trim() : "";
    const horas = Number(horasTexto);
    if (!horasTexto || !Number.isInteger(horas) || horas < 0 || horas > 24) {
      return { ok: false, message: "Informe as horas incluídas no valor" };
    }
    horasIncluidas = horas;
  }

  const id =
    typeof input.id === "string" && input.id.length > 0 ? input.id : undefined;

  return {
    ok: true,
    data: {
      id,
      descricao,
      valor,
      tempo,
      meta: meta.meta,
      metaQuantidade: meta.metaQuantidade,
      metaPor: meta.metaPor,
      bonus,
      escopo,
      calculo,
      adicional,
      horasIncluidas,
    },
  };
}
