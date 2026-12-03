import {
  bonusPorMeta,
  centsFromReais,
  isEspelho,
  metaAtingida,
  parseMetaQuantidade,
  reaisFromCents,
  valorAvulsoCentavos,
} from "./regras";

export type ComissaoOrigem = {
  descricao: string;
  detalhe?: string;
  valor: string | null;
  bonus: string | null;
  meta: string | null;
  quantidade: number;
  porFolha?: boolean;
};

export type AvulsoOrigem = ComissaoOrigem & {
  horas: number | null;
};

export type FechamentoInput = {
  pecas: ComissaoOrigem[];
  servicos: ComissaoOrigem[];
  avulsos: AvulsoOrigem[];
  deslocamentoCarro: boolean;
  valorCarro?: string | null;
  valorCorridaEspelho?: string | null;
};

export type FechamentoLinha = {
  descricao: string;
  valor: number;
};

export type FechamentoDia = {
  linhas: FechamentoLinha[];
  total: number;
  bateuMeta: boolean;
};

function quantidade(value: number): number {
  return Math.max(1, Math.trunc(value) || 1);
}

function comDetalhe(descricao: string, detalhe?: string): string {
  return detalhe ? `${descricao} · ${detalhe}` : descricao;
}

function bonusDoGrupo(
  linhas: readonly ComissaoOrigem[],
  add: (descricao: string, centavos: number) => void,
): boolean {
  const grupos = new Map<
    string,
    { quantidade: number; bonus: number; meta: string | null }
  >();

  for (const linha of linhas) {
    const atual = grupos.get(linha.descricao) ?? {
      quantidade: 0,
      bonus: centsFromReais(linha.bonus),
      meta: linha.meta,
    };
    atual.quantidade += quantidade(linha.quantidade);
    grupos.set(linha.descricao, atual);
  }

  let bateu = false;
  for (const [descricao, grupo] of grupos) {
    const meta = parseMetaQuantidade(grupo.meta);
    if (!meta) continue;
    if (metaAtingida(meta, grupo.quantidade)) bateu = true;
    const bonus = bonusPorMeta(meta, grupo.quantidade, grupo.bonus);
    if (bonus > 0) add(`Bônus ${descricao}`, bonus);
  }
  return bateu;
}

export function fecharComissaoDia(input: FechamentoInput): FechamentoDia {
  const linhas: { descricao: string; centavos: number }[] = [];

  function add(descricao: string, centavos: number) {
    if (centavos <= 0) return;
    linhas.push({ descricao, centavos });
  }

  let bateuMeta = false;

  for (const peca of input.pecas) {
    const qtd = quantidade(peca.quantidade);
    const rotulo = peca.porFolha
      ? `${peca.descricao} · ${qtd} ${qtd > 1 ? "folhas" : "folha"}`
      : `${peca.descricao} × ${qtd}`;
    add(comDetalhe(rotulo, peca.detalhe), centsFromReais(peca.valor) * qtd);
    if (peca.porFolha) {
      add(`Bônus ${peca.descricao}`, centsFromReais(peca.bonus));
      bateuMeta = true;
    }
  }

  if (bonusDoGrupo(input.pecas.filter((peca) => !peca.porFolha), add)) {
    bateuMeta = true;
  }

  for (const servico of input.servicos) {
    const qtd = quantidade(servico.quantidade);
    add(
      comDetalhe(`${servico.descricao} × ${qtd}`, servico.detalhe),
      centsFromReais(servico.valor) * qtd,
    );
  }

  if (bonusDoGrupo(input.servicos, add)) bateuMeta = true;

  for (const avulso of input.avulsos) {
    add(
      avulso.descricao,
      valorAvulsoCentavos({
        descricao: avulso.descricao,
        valor: avulso.valor,
        bonus: avulso.bonus,
        quantidade: avulso.quantidade,
        horas: avulso.horas,
      }),
    );
  }

  const espelhos = input.pecas.filter((peca) => isEspelho(peca.descricao));
  const outras = input.pecas.filter((peca) => !isEspelho(peca.descricao));
  const folhasEspelho = espelhos.reduce(
    (total, peca) => total + quantidade(peca.quantidade),
    0,
  );
  if (espelhos.length > 0 && folhasEspelho === 1 && outras.length === 0) {
    add("Corrida do espelho", centsFromReais(input.valorCorridaEspelho ?? "25.00"));
  }

  if (input.deslocamentoCarro && bateuMeta) {
    add("Deslocamento com carro", centsFromReais(input.valorCarro ?? "100.00"));
  }

  const total = linhas.reduce((soma, linha) => soma + linha.centavos, 0);
  return {
    linhas: linhas.map((linha) => ({
      descricao: linha.descricao,
      valor: reaisFromCents(linha.centavos),
    })),
    total: reaisFromCents(total),
    bateuMeta,
  };
}
