import type { ServicoCalculo } from "@/db/schema";
import {
  metaAtingida,
  resolverMeta,
  type MetaPor,
  type Periodo,
} from "./meta";
import {
  centsFromReais,
  isEspelho,
  reaisFromCents,
  valorAvulsoCentavos,
} from "./regras";

export type ComissaoOrigem = {
  descricao: string;
  detalhe?: string;
  valor: string | null;
  bonus: string | null;
  meta?: string | null;
  metaQuantidade?: number | null;
  metaPor?: MetaPor | null;
  quantidade: number;
  porFolha?: boolean;
  /** Período em que o vão foi concluído. Só conta para meta por período. */
  periodo?: Periodo | null;
};

export type AvulsoOrigem = {
  descricao: string;
  valor: string | null;
  calculo: ServicoCalculo | null;
  adicional: string | null;
  horasIncluidas: number | null;
  quantidade: number;
  horas: number | null;
};

export type FechamentoInput = {
  pecas: ComissaoOrigem[];
  servicos: ComissaoOrigem[];
  avulsos: AvulsoOrigem[];
  /** Corrida somada quando a única peça do dia é um espelho. */
  valorCorridaEspelho?: string | null;
};

export type FechamentoLinha = {
  descricao: string;
  valor: number;
};

export type FechamentoDia = {
  linhas: FechamentoLinha[];
  total: number;
};

const PERIODO_LABEL: Record<Periodo, string> = { manha: "manhã", tarde: "tarde" };

function quantidade(value: number): number {
  return Math.max(1, Math.trunc(value) || 1);
}

function comDetalhe(descricao: string, detalhe?: string): string {
  return detalhe ? `${descricao} · ${detalhe}` : descricao;
}

/**
 * Bônus por tipo: a quantidade do mesmo tipo no dia (ou no mesmo período,
 * manhã ou tarde) precisa chegar na meta. Tipos diferentes não se somam.
 */
function bonusDoGrupo(
  linhas: readonly ComissaoOrigem[],
  add: (descricao: string, centavos: number) => void,
): void {
  const grupos = new Map<
    string,
    { rotulo: string; quantidade: number; bonus: number; meta: NonNullable<ReturnType<typeof resolverMeta>> }
  >();

  for (const linha of linhas) {
    const meta = resolverMeta(linha);
    const bonus = centsFromReais(linha.bonus);
    if (!meta || bonus <= 0) continue;

    const periodo = meta.modo === "periodo" ? (linha.periodo ?? null) : null;
    const chave = `${linha.descricao}|${periodo ?? ""}`;
    const rotulo = periodo
      ? `Bônus ${linha.descricao} (${PERIODO_LABEL[periodo]})`
      : `Bônus ${linha.descricao}`;
    const atual = grupos.get(chave) ?? { rotulo, quantidade: 0, bonus, meta };
    atual.quantidade += quantidade(linha.quantidade);
    grupos.set(chave, atual);
  }

  for (const grupo of grupos.values()) {
    if (metaAtingida(grupo.meta, grupo.quantidade)) add(grupo.rotulo, grupo.bonus);
  }
}

export function fecharComissaoDia(input: FechamentoInput): FechamentoDia {
  const linhas: { descricao: string; centavos: number }[] = [];

  function add(descricao: string, centavos: number) {
    if (centavos <= 0) return;
    linhas.push({ descricao, centavos });
  }

  for (const peca of input.pecas) {
    const qtd = quantidade(peca.quantidade);
    const rotulo = peca.porFolha
      ? `${peca.descricao} · ${qtd} ${qtd > 1 ? "folhas" : "folha"}`
      : `${peca.descricao} × ${qtd}`;
    add(comDetalhe(rotulo, peca.detalhe), centsFromReais(peca.valor) * qtd);
  }
  bonusDoGrupo(input.pecas, add);

  for (const servico of input.servicos) {
    const qtd = quantidade(servico.quantidade);
    add(
      comDetalhe(`${servico.descricao} × ${qtd}`, servico.detalhe),
      centsFromReais(servico.valor) * qtd,
    );
  }
  bonusDoGrupo(input.servicos, add);

  for (const avulso of input.avulsos) {
    add(avulso.descricao, valorAvulsoCentavos(avulso));
  }

  // Ida só para um espelho: soma a corrida. Se houve qualquer outro trabalho
  // ou lançamento no dia, a corrida já está paga (ou o admin ajusta).
  const pecasDoDia = input.pecas.reduce((total, peca) => total + quantidade(peca.quantidade), 0);
  const soEspelho =
    input.pecas.length > 0 && input.pecas.every((peca) => isEspelho(peca.descricao));
  if (soEspelho && pecasDoDia === 1 && input.servicos.length === 0 && input.avulsos.length === 0) {
    add("Corrida do espelho", centsFromReais(input.valorCorridaEspelho ?? "25.00"));
  }

  const total = linhas.reduce((soma, linha) => soma + linha.centavos, 0);
  return {
    linhas: linhas.map((linha) => ({
      descricao: linha.descricao,
      valor: reaisFromCents(linha.centavos),
    })),
    total: reaisFromCents(total),
  };
}
