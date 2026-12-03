import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  diasInstalador,
  lancamentosAvulsos,
  measurements,
  servicos,
  users,
} from "@/db/schema";
import { hasRole } from "@/lib/auth/permissions";
import { isDeslocamentoCarro } from "@/lib/comissao/regras";
import { fecharComissaoDia, type AvulsoOrigem, type FechamentoDia } from "@/lib/comissao/fechar";
import { origensDoVao, vaoContaNoDia } from "@/lib/comissao/vao";

export type LancamentoDiaView = {
  id: string;
  descricao: string;
  quantidade: number;
  horas: string | null;
  valor: string;
  bonus: string | null;
};

export type CatalogoAvulso = {
  id: string;
  descricao: string;
  valor: string;
  tempo: string | null;
  meta: string | null;
  bonus: string | null;
};

export type InstaladorComissao = {
  id: string;
  name: string;
};

export type DiaInstalador = {
  deslocamentoCarro: boolean;
  lancamentos: LancamentoDiaView[];
  fechamento: FechamentoDia;
};

export type ComissaoDia = {
  instaladores: InstaladorComissao[];
  porInstalador: Record<string, DiaInstalador>;
  catalogo: CatalogoAvulso[];
};

const VAZIO: FechamentoDia = { linhas: [], total: 0, bateuMeta: false };

export async function carregarComissaoDia(dia: string): Promise<ComissaoDia> {
  const db = getDb();
  const [userRows, servicoRows, diaRows, lancamentoRows, medicoes] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, roles: users.roles, active: users.active })
      .from(users)
      .where(eq(users.active, true))
      .orderBy(asc(users.name)),
    db
      .select({
        id: servicos.id,
        descricao: servicos.descricao,
        valor: servicos.valor,
        tempo: servicos.tempo,
        meta: servicos.meta,
        bonus: servicos.bonus,
        escopo: servicos.escopo,
      })
      .from(servicos)
      .where(eq(servicos.escopo, "avulso"))
      .orderBy(asc(servicos.descricao)),
    db
      .select({
        userId: diasInstalador.userId,
        deslocamentoCarro: diasInstalador.deslocamentoCarro,
      })
      .from(diasInstalador)
      .where(eq(diasInstalador.data, dia)),
    db
      .select({
        id: lancamentosAvulsos.id,
        userId: lancamentosAvulsos.userId,
        descricao: lancamentosAvulsos.descricao,
        quantidade: lancamentosAvulsos.quantidade,
        horas: lancamentosAvulsos.horas,
        valor: lancamentosAvulsos.valor,
        bonus: lancamentosAvulsos.bonus,
        meta: lancamentosAvulsos.meta,
      })
      .from(lancamentosAvulsos)
      .where(eq(lancamentosAvulsos.data, dia))
      .orderBy(asc(lancamentosAvulsos.createdAt)),
    db
      .select({
        number: measurements.number,
        cliente: measurements.cliente,
        items: measurements.items,
      })
      .from(measurements)
      .where(isNull(measurements.archivedAt)),
  ]);

  const instaladores = userRows
    .filter((user) => hasRole(user.roles, "instalador"))
    .map((user) => ({ id: user.id, name: user.name }));

  const catalogo = servicoRows
    .filter((servico) => !isDeslocamentoCarro(servico.descricao))
    .map((servico) => ({
      id: servico.id,
      descricao: servico.descricao,
      valor: servico.valor,
      tempo: servico.tempo,
      meta: servico.meta,
      bonus: servico.bonus,
    }));

  const valorCarro =
    servicoRows.find((servico) => isDeslocamentoCarro(servico.descricao))?.valor ?? "100.00";
  const valorCorrida =
    servicoRows.find((servico) => /corrida/i.test(servico.descricao) && !servico.descricao.includes("+"))
      ?.valor ?? "25.00";

  const carroPorUsuario = new Map(diaRows.map((row) => [row.userId, row.deslocamentoCarro]));
  const avulsosPorUsuario = new Map<string, AvulsoOrigem[]>();
  const lancamentosPorUsuario = new Map<string, LancamentoDiaView[]>();

  for (const row of lancamentoRows) {
    const avulsos = avulsosPorUsuario.get(row.userId) ?? [];
    avulsos.push({
      descricao: row.descricao,
      valor: row.valor,
      bonus: row.bonus,
      meta: row.meta,
      quantidade: row.quantidade,
      horas: row.horas == null ? null : Number(row.horas),
    });
    avulsosPorUsuario.set(row.userId, avulsos);

    const views = lancamentosPorUsuario.get(row.userId) ?? [];
    views.push({
      id: row.id,
      descricao: row.descricao,
      quantidade: row.quantidade,
      horas: row.horas,
      valor: row.valor,
      bonus: row.bonus,
    });
    lancamentosPorUsuario.set(row.userId, views);
  }

  const pecasPorUsuario = new Map<string, ReturnType<typeof origensDoVao>["pecas"]>();
  const servicosPorUsuario = new Map<string, ReturnType<typeof origensDoVao>["servicos"]>();

  for (const medicao of medicoes) {
    const detalhe = [medicao.number, medicao.cliente].filter(Boolean).join(" · ");
    for (const item of medicao.items ?? []) {
      const installerId = item.installationProgress?.installerId;
      if (!installerId || !vaoContaNoDia(item.installationProgress, dia, installerId)) {
        continue;
      }
      const origens = origensDoVao(item, detalhe || undefined);
      pecasPorUsuario.set(installerId, [
        ...(pecasPorUsuario.get(installerId) ?? []),
        ...origens.pecas,
      ]);
      servicosPorUsuario.set(installerId, [
        ...(servicosPorUsuario.get(installerId) ?? []),
        ...origens.servicos,
      ]);
    }
  }

  const porInstalador: Record<string, DiaInstalador> = {};
  for (const instalador of instaladores) {
    const pecas = pecasPorUsuario.get(instalador.id) ?? [];
    const servicosDoDia = servicosPorUsuario.get(instalador.id) ?? [];
    const avulsos = avulsosPorUsuario.get(instalador.id) ?? [];
    const fechamento =
      pecas.length === 0 && servicosDoDia.length === 0 && avulsos.length === 0 &&
      !carroPorUsuario.get(instalador.id)
        ? VAZIO
        : fecharComissaoDia({
            pecas,
            servicos: servicosDoDia,
            avulsos,
            deslocamentoCarro: carroPorUsuario.get(instalador.id) ?? false,
            valorCarro,
            valorCorridaEspelho: valorCorrida,
          });
    porInstalador[instalador.id] = {
      deslocamentoCarro: carroPorUsuario.get(instalador.id) ?? false,
      lancamentos: lancamentosPorUsuario.get(instalador.id) ?? [],
      fechamento,
    };
  }

  return { instaladores, porInstalador, catalogo };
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
      escopo: servicos.escopo,
    })
    .from(servicos)
    .where(and(eq(servicos.id, id), eq(servicos.escopo, "avulso")))
    .limit(1);
  return row ?? null;
}
