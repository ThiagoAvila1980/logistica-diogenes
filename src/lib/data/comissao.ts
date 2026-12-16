import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  comissaoDias,
  comissaoPagamentos,
  lancamentosAvulsos,
  measurements,
  servicos,
  users,
  type ComissaoDiaAjuste,
  type ComissaoDiaLinha,
  type ServicoCalculo,
} from "@/db/schema";
import { hasRole } from "@/lib/auth/permissions";
import {
  fecharComissaoDia,
  type AvulsoOrigem,
  type ComissaoOrigem,
  type FechamentoDia,
} from "@/lib/comissao/fechar";
import { shiftIsoDate } from "@/lib/comissao/datas";
import { reaisFromCents, valorAvulsoCentavos } from "@/lib/comissao/regras";
import { diaPagamentoVao, origensDoVao } from "@/lib/comissao/vao";
import { applyComissaoPeca, vaoSemFolhas } from "@/lib/comissao/peca";
import { listMeasurementLookups } from "@/lib/data/lookups";
import { getSaoPauloIsoDate } from "@/lib/installation/agenda";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

export type DiaStatus = "aberto" | "aprovado" | "pago";

export type LancamentoDiaView = {
  id: string;
  descricao: string;
  quantidade: number;
  horas: string | null;
  valor: string;
  calculo: ServicoCalculo;
  /** Valor do lançamento em reais, já com adicional por peça ou por hora. */
  total: number;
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
  status: DiaStatus;
  lancamentos: LancamentoDiaView[];
  fechamento: FechamentoDia;
  ajustes: ComissaoDiaAjuste[];
  aprovadoEm: string | null;
  /** Vãos concluídos no dia sem número de folhas: impedem a aprovação. */
  vaosSemFolhas: number;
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
  vaosSemFolhas: number;
};

const VAZIO: FechamentoDia = { linhas: [], total: 0 };

/** São Paulo não tem horário de verão desde 2019: o dia começa às 00:00 -03:00. */
function inicioDoDiaSp(dia: string): Date {
  return new Date(`${dia}T00:00:00-03:00`);
}

function movimentoVazio(): Movimento {
  return { pecas: [], servicos: [], avulsos: [], lancamentos: [], vaosSemFolhas: 0 };
}

function temMovimento(movimento: Movimento | undefined): boolean {
  return Boolean(
    movimento &&
      (movimento.pecas.length > 0 ||
        movimento.servicos.length > 0 ||
        movimento.avulsos.length > 0 ||
        movimento.vaosSemFolhas > 0),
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
    const avulso: AvulsoOrigem = {
      descricao: row.descricao,
      valor: row.valor,
      calculo: row.calculo,
      adicional: row.adicional,
      horasIncluidas: row.horasIncluidas,
      quantidade: row.quantidade,
      horas: row.horas == null ? null : Number(row.horas),
    };
    movimento.avulsos.push(avulso);
    movimento.lancamentos.push({
      id: row.id,
      descricao: row.descricao,
      quantidade: row.quantidade,
      horas: row.horas,
      valor: row.valor,
      calculo: row.calculo,
      total: reaisFromCents(valorAvulsoCentavos(avulso)),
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
      // catálogo atual. A aprovação do dia congela esse valor.
      const comPreco = item.comissaoPeca
        ? item
        : applyComissaoPeca(item, lookups.tipoEnvidracamento);
      const origens = origensDoVao(comPreco, detalhe || undefined);
      const movimento = de(installerId);
      movimento.pecas.push(...origens.pecas);
      movimento.servicos.push(...origens.servicos);
      if (vaoSemFolhas(item, lookups.tipoEnvidracamento)) movimento.vaosSemFolhas += 1;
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

/** Conta do dia recalculada agora. Usada na aprovação, que grava a cópia. */
export async function calcularFechamentoDia(
  userId: string,
  dia: string,
): Promise<{ fechamento: FechamentoDia; vaosSemFolhas: number }> {
  const { porUsuario, valorCorrida } = await carregarMovimentoDia(dia, userId);
  const movimento = porUsuario.get(userId);
  return {
    fechamento: fechar(movimento, valorCorrida),
    vaosSemFolhas: movimento?.vaosSemFolhas ?? 0,
  };
}

function fechamentoAprovado(registro: {
  linhas: ComissaoDiaLinha[];
  ajustes: ComissaoDiaAjuste[];
  total: string;
}): FechamentoDia {
  return {
    linhas: [
      ...registro.linhas,
      ...registro.ajustes.map((ajuste) => ({
        descricao: `Ajuste: ${ajuste.descricao}`,
        valor: ajuste.valor,
      })),
    ],
    total: Number(registro.total),
  };
}

export async function carregarComissaoDia(dia: string): Promise<ComissaoDia> {
  const db = getDb();
  const [userRows, servicoRows, registros, movimento] = await Promise.all([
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
    db
      .select({
        userId: comissaoDias.userId,
        linhas: comissaoDias.linhas,
        ajustes: comissaoDias.ajustes,
        total: comissaoDias.total,
        status: comissaoDias.status,
        aprovadoEm: comissaoDias.aprovadoEm,
      })
      .from(comissaoDias)
      .where(eq(comissaoDias.data, dia)),
    carregarMovimentoDia(dia),
  ]);

  const registroPorUsuario = new Map(registros.map((registro) => [registro.userId, registro]));

  // Instalador ativo sempre aparece. Quem saiu (ou admin que concluiu vão)
  // aparece no dia em que tem trabalho, para nada ficar sem pagar.
  const instaladores = userRows
    .filter(
      (user) =>
        (user.active && hasRole(user.roles, "instalador")) ||
        temMovimento(movimento.porUsuario.get(user.id)) ||
        registroPorUsuario.has(user.id),
    )
    .map((user) => ({ id: user.id, name: user.name, ativo: user.active }));

  const porInstalador: Record<string, DiaInstalador> = {};
  for (const instalador of instaladores) {
    const doUsuario = movimento.porUsuario.get(instalador.id);
    const registro = registroPorUsuario.get(instalador.id);
    porInstalador[instalador.id] = registro
      ? {
          status: registro.status,
          lancamentos: doUsuario?.lancamentos ?? [],
          fechamento: fechamentoAprovado(registro),
          ajustes: registro.ajustes,
          aprovadoEm: registro.aprovadoEm.toISOString(),
          vaosSemFolhas: doUsuario?.vaosSemFolhas ?? 0,
        }
      : {
          status: "aberto",
          lancamentos: doUsuario?.lancamentos ?? [],
          fechamento: fechar(doUsuario, movimento.valorCorrida),
          ajustes: [],
          aprovadoEm: null,
          vaosSemFolhas: doUsuario?.vaosSemFolhas ?? 0,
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

export async function diaJaAprovado(userId: string, dia: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ status: comissaoDias.status })
    .from(comissaoDias)
    .where(and(eq(comissaoDias.userId, userId), eq(comissaoDias.data, dia)))
    .limit(1);
  return Boolean(row);
}

export type SaldoComissao = {
  aPagar: number;
  diasAprovados: number;
};

/** Soma dos dias aprovados e ainda não pagos, por instalador. */
export async function carregarSaldos(userId?: string): Promise<Map<string, SaldoComissao>> {
  const db = getDb();
  const rows = await db
    .select({
      userId: comissaoDias.userId,
      total: sql<string>`coalesce(sum(${comissaoDias.total}), 0)`,
      dias: sql<number>`count(*)::int`,
    })
    .from(comissaoDias)
    .where(
      and(
        eq(comissaoDias.status, "aprovado"),
        userId ? eq(comissaoDias.userId, userId) : undefined,
      ),
    )
    .groupBy(comissaoDias.userId);

  return new Map(
    rows.map((row) => [row.userId, { aPagar: Number(row.total), diasAprovados: row.dias }]),
  );
}

export type PagamentoView = {
  id: string;
  total: number;
  pagoEm: string;
  observacao: string | null;
};

export async function carregarPagamentos(userId: string, limite = 10): Promise<PagamentoView[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: comissaoPagamentos.id,
      total: comissaoPagamentos.total,
      pagoEm: comissaoPagamentos.pagoEm,
      observacao: comissaoPagamentos.observacao,
    })
    .from(comissaoPagamentos)
    .where(eq(comissaoPagamentos.userId, userId))
    .orderBy(desc(comissaoPagamentos.pagoEm))
    .limit(limite);
  return rows.map((row) => ({
    id: row.id,
    total: Number(row.total),
    pagoEm: row.pagoEm.toISOString(),
    observacao: row.observacao,
  }));
}

/**
 * Dias que já terminaram, tiveram trabalho e ainda não foram aprovados.
 * Olha só os últimos `janela` dias para não ler a base inteira.
 */
export async function carregarDiasEmAberto(janela = 60): Promise<Map<string, string[]>> {
  const db = getDb();
  const hoje = getSaoPauloIsoDate();
  const desde = shiftIsoDate(hoje, -janela);

  const [lancamentoRows, medicoes, registros] = await Promise.all([
    db
      .select({ userId: lancamentosAvulsos.userId, data: lancamentosAvulsos.data })
      .from(lancamentosAvulsos)
      .where(gte(lancamentosAvulsos.data, desde)),
    db
      .select({ items: measurements.items })
      .from(measurements)
      .where(gte(measurements.updatedAt, inicioDoDiaSp(desde))),
    db
      .select({ userId: comissaoDias.userId, data: comissaoDias.data })
      .from(comissaoDias)
      .where(gte(comissaoDias.data, desde)),
  ]);

  const aprovados = new Set(registros.map((row) => `${row.userId}|${row.data}`));
  const dias = new Map<string, Set<string>>();
  const marcar = (userId: string, data: string) => {
    if (data < desde || data >= hoje) return;
    if (aprovados.has(`${userId}|${data}`)) return;
    const set = dias.get(userId) ?? new Set<string>();
    set.add(data);
    dias.set(userId, set);
  };

  for (const row of lancamentoRows) marcar(row.userId, row.data);
  for (const medicao of medicoes) {
    for (const item of (medicao.items ?? []) as MeasurementLineItem[]) {
      const progress = item.installationProgress;
      const dia = diaPagamentoVao(progress);
      if (progress?.installerId && dia) marcar(progress.installerId, dia);
    }
  }

  return new Map(
    [...dias].map(([userId, set]) => [userId, [...set].sort().reverse()]),
  );
}
