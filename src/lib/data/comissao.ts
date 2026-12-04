import { and, asc, eq, gte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  lancamentosAvulsos,
  measurements,
  servicos,
  users,
  type ServicoCalculo,
} from "@/db/schema";
import { hasRole } from "@/lib/auth/permissions";
import {
  fecharComissaoDia,
  type AvulsoOrigem,
  type ComissaoOrigem,
  type FechamentoDia,
} from "@/lib/comissao/fechar";
import { diaPagamentoVao, origensDoVao } from "@/lib/comissao/vao";
import { applyComissaoPeca } from "@/lib/comissao/peca";
import { listMeasurementLookups } from "@/lib/data/lookups";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

export type LancamentoDiaView = {
  id: string;
  descricao: string;
  quantidade: number;
  horas: string | null;
  valor: string;
  calculo: ServicoCalculo;
};

export type CatalogoAvulso = {
  id: string;
  descricao: string;
  valor: string;
  calculo: ServicoCalculo;
  adicional: string | null;
  horasIncluidas: number | null;
};

export type InstaladorComissao = {
  id: string;
  name: string;
  ativo: boolean;
};

export type DiaInstalador = {
  lancamentos: LancamentoDiaView[];
  fechamento: FechamentoDia;
};

export type ComissaoDia = {
  instaladores: InstaladorComissao[];
  porInstalador: Record<string, DiaInstalador>;
  catalogo: CatalogoAvulso[];
};

type Movimento = {
  pecas: ComissaoOrigem[];
  servicos: ComissaoOrigem[];
  avulsos: AvulsoOrigem[];
  lancamentos: LancamentoDiaView[];
};

const VAZIO: FechamentoDia = { linhas: [], total: 0 };

/** São Paulo não tem horário de verão desde 2019: o dia começa às 00:00 -03:00. */
function inicioDoDiaSp(dia: string): Date {
  return new Date(`${dia}T00:00:00-03:00`);
}

function movimentoVazio(): Movimento {
  return { pecas: [], servicos: [], avulsos: [], lancamentos: [] };
}

function temMovimento(movimento: Movimento | undefined): boolean {
  return Boolean(
    movimento &&
      (movimento.pecas.length > 0 ||
        movimento.servicos.length > 0 ||
        movimento.avulsos.length > 0),
  );
}

/** Vãos concluídos e lançamentos avulsos do dia, por instalador. */
async function carregarMovimentoDia(
  dia: string,
  userId?: string,
): Promise<{ porUsuario: Map<string, Movimento>; valorCorrida: string }> {
  const db = getDb();
  const [lancamentoRows, medicoes, corridaRows, lookups] = await Promise.all([
    db
      .select({
        id: lancamentosAvulsos.id,
        userId: lancamentosAvulsos.userId,
        descricao: lancamentosAvulsos.descricao,
        quantidade: lancamentosAvulsos.quantidade,
        horas: lancamentosAvulsos.horas,
        valor: lancamentosAvulsos.valor,
        calculo: lancamentosAvulsos.calculo,
        adicional: lancamentosAvulsos.adicional,
        horasIncluidas: lancamentosAvulsos.horasIncluidas,
      })
      .from(lancamentosAvulsos)
      .where(
        and(
          eq(lancamentosAvulsos.data, dia),
          userId ? eq(lancamentosAvulsos.userId, userId) : undefined,
        ),
      )
      .orderBy(asc(lancamentosAvulsos.createdAt)),
    // Concluir um vão atualiza a OS: só as OS mexidas a partir do dia podem ter vão dele.
    // OS arquivada continua contando: o trabalho foi feito.
    db
      .select({
        number: measurements.number,
        cliente: measurements.cliente,
        items: measurements.items,
      })
      .from(measurements)
      .where(gte(measurements.updatedAt, inicioDoDiaSp(dia))),
    db
      .select({ descricao: servicos.descricao, valor: servicos.valor, calculo: servicos.calculo })
      .from(servicos)
      .where(eq(servicos.escopo, "avulso")),
    listMeasurementLookups(),
  ]);

  const porUsuario = new Map<string, Movimento>();
  const de = (id: string) => {
    const atual = porUsuario.get(id) ?? movimentoVazio();
    porUsuario.set(id, atual);
    return atual;
  };

  for (const row of lancamentoRows) {
    const movimento = de(row.userId);
    movimento.avulsos.push({
      descricao: row.descricao,
      valor: row.valor,
      calculo: row.calculo,
      adicional: row.adicional,
      horasIncluidas: row.horasIncluidas,
      quantidade: row.quantidade,
      horas: row.horas == null ? null : Number(row.horas),
    });
    movimento.lancamentos.push({
      id: row.id,
      descricao: row.descricao,
      quantidade: row.quantidade,
      horas: row.horas,
      valor: row.valor,
      calculo: row.calculo,
    });
  }

  for (const medicao of medicoes) {
    const detalhe = [medicao.number, medicao.cliente].filter(Boolean).join(" · ");
    for (const item of (medicao.items ?? []) as MeasurementLineItem[]) {
      const progress = item.installationProgress;
      const installerId = progress?.installerId;
      if (!installerId || (userId && installerId !== userId)) continue;
      if (diaPagamentoVao(progress) !== dia) continue;
      // Vão concluído antes da comissão existir não tem preço gravado: usa o
      // catálogo atual.
      const comPreco = item.comissaoPeca
        ? item
        : applyComissaoPeca(item, lookups.tipoEnvidracamento);
      const origens = origensDoVao(comPreco, detalhe || undefined);
      const movimento = de(installerId);
      movimento.pecas.push(...origens.pecas);
      movimento.servicos.push(...origens.servicos);
    }
  }

  const corrida = corridaRows.find(
    (servico) => servico.calculo === "unidade" && /corrida/i.test(servico.descricao),
  );
  return { porUsuario, valorCorrida: corrida?.valor ?? "25.00" };
}

function fechar(movimento: Movimento | undefined, valorCorrida: string): FechamentoDia {
  if (!temMovimento(movimento)) return VAZIO;
  return fecharComissaoDia({
    pecas: movimento!.pecas,
    servicos: movimento!.servicos,
    avulsos: movimento!.avulsos,
    valorCorridaEspelho: valorCorrida,
  });
}

export async function carregarComissaoDia(dia: string): Promise<ComissaoDia> {
  const db = getDb();
  const [userRows, servicoRows, movimento] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, roles: users.roles, active: users.active })
      .from(users)
      .orderBy(asc(users.name)),
    db
      .select({
        id: servicos.id,
        descricao: servicos.descricao,
        valor: servicos.valor,
        calculo: servicos.calculo,
        adicional: servicos.adicional,
        horasIncluidas: servicos.horasIncluidas,
      })
      .from(servicos)
      .where(eq(servicos.escopo, "avulso"))
      .orderBy(asc(servicos.descricao)),
    carregarMovimentoDia(dia),
  ]);

  // Instalador ativo sempre aparece. Quem saiu (ou admin que concluiu vão)
  // aparece no dia em que tem trabalho, para nada ficar sem pagar.
  const instaladores = userRows
    .filter(
      (user) =>
        (user.active && hasRole(user.roles, "instalador")) ||
        temMovimento(movimento.porUsuario.get(user.id)),
    )
    .map((user) => ({ id: user.id, name: user.name, ativo: user.active }));

  const porInstalador: Record<string, DiaInstalador> = {};
  for (const instalador of instaladores) {
    const doUsuario = movimento.porUsuario.get(instalador.id);
    porInstalador[instalador.id] = {
      lancamentos: doUsuario?.lancamentos ?? [],
      fechamento: fechar(doUsuario, movimento.valorCorrida),
    };
  }

  return { instaladores, porInstalador, catalogo: servicoRows };
}

export async function servicoAvulsoPorId(id: string) {
  const db = getDb();
  const [row] = await db
    .select({
      id: servicos.id,
      descricao: servicos.descricao,
      valor: servicos.valor,
      tempo: servicos.tempo,
      meta: servicos.meta,
      bonus: servicos.bonus,
      calculo: servicos.calculo,
      adicional: servicos.adicional,
      horasIncluidas: servicos.horasIncluidas,
    })
    .from(servicos)
    .where(and(eq(servicos.id, id), eq(servicos.escopo, "avulso")))
    .limit(1);
  return row ?? null;
}
