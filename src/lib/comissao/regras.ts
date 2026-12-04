/** Dinheiro e cálculo dos lançamentos avulsos da comissão do instalador. */

import type { ServicoCalculo } from "@/db/schema";

export function centsFromReais(value: string | number | null | undefined): number {
  if (value == null || value === "") return 0;
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

export function reaisFromCents(cents: number): number {
  return cents / 100;
}

export function isEspelho(descricao: string): boolean {
  return /espelho/i.test(descricao);
}

export type CampoAvulso = "pecas" | "horas" | "quantidade";

export function campoAvulso(calculo: ServicoCalculo | null | undefined): CampoAvulso {
  if (calculo === "base_mais_unidade") return "pecas";
  if (calculo === "base_mais_hora") return "horas";
  return "quantidade";
}

export type AvulsoCalculo = {
  calculo: ServicoCalculo | null | undefined;
  valor: string | null;
  adicional: string | null;
  horasIncluidas: number | null;
  quantidade: number;
  horas: number | null;
};

export function valorAvulsoCentavos(input: AvulsoCalculo): number {
  const valor = centsFromReais(input.valor);
  const adicional = centsFromReais(input.adicional);
  const quantidade = Math.max(1, Math.trunc(input.quantidade) || 1);

  if (input.calculo === "base_mais_unidade") {
    return valor + adicional * quantidade;
  }

  if (input.calculo === "base_mais_hora") {
    const incluidas = Math.max(0, input.horasIncluidas ?? 0);
    const horas = input.horas == null || input.horas <= 0 ? incluidas : input.horas;
    const extras = Math.max(0, Math.ceil(horas) - incluidas);
    return valor + adicional * extras;
  }

  return valor * quantidade;
}
