"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { comissaoDias, comissaoPagamentos, lancamentosAvulsos } from "@/db/schema";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { hasAnyRole } from "@/lib/auth/permissions";
import { requireRole } from "@/lib/auth/require-role";
import { campoAvulso, centsFromReais, reaisFromCents } from "@/lib/comissao/regras";
import {
  calcularFechamentoDia,
  diaJaAprovado,
  servicoAvulsoPorId,
} from "@/lib/data/comissao";
import { gravarFolhasVao } from "@/lib/data/comissao-folhas";
import { getDb } from "@/lib/db";
import { getSaoPauloIsoDate, isAgendaIsoDate } from "@/lib/installation/agenda";
import { revalidateOSRoutes } from "@/lib/revalidate";
import { alturaFolhaSchema } from "@/lib/workflow/schemas";

export type ComissaoActionResult =
  | { success: true }
  | { success: false; message: string };

const SEM_PERMISSAO: ComissaoActionResult = {
  success: false,
  message: "Sem permissão para esta ação",
};

const DIA_APROVADO: ComissaoActionResult = {
  success: false,
  message: "Dia já aprovado para pagamento. Peça ao admin para reabrir.",
};

/** Gestor lança para qualquer instalador e dia; o instalador só para si e só hoje. */
async function sessaoDoLancamento(userId: string, data: string) {
  const session = await requireRole(["admin", "gerente", "instalador"]);
  const gestor = hasAnyRole(session.roles, ["admin", "gerente"]);
  if (gestor) return session;
  if (session.userId !== userId) return null;
  if (data !== getSaoPauloIsoDate()) return null;
  return session;
}

const diaSchema = z.object({
  userId: z.string().uuid(),
  data: z.string().refine(isAgendaIsoDate, "Data inválida"),
});

const lancamentoSchema = diaSchema.extend({
  servicoId: z.string().uuid(),
  quantidade: z.coerce.number().int().min(1).max(999).default(1),
  horas: z.coerce.number().min(0).max(24).optional(),
});

export async function addLancamentoAvulsoAction(
  raw: z.infer<typeof lancamentoSchema>,
): Promise<ComissaoActionResult> {
  const parsed = lancamentoSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Não foi possível lançar o serviço." };

  let session;
  try {
    session = await sessaoDoLancamento(parsed.data.userId, parsed.data.data);
  } catch {
    return SEM_PERMISSAO;
  }
  if (!session) return SEM_PERMISSAO;

  if (await diaJaAprovado(parsed.data.userId, parsed.data.data)) return DIA_APROVADO;

  const servico = await servicoAvulsoPorId(parsed.data.servicoId);
  if (!servico) return { success: false, message: "Serviço avulso não encontrado." };

  const campo = campoAvulso(servico.calculo);
  const quantidade = campo === "horas" ? 1 : parsed.data.quantidade;
  const horas =
    campo === "horas"
      ? (parsed.data.horas == null || parsed.data.horas <= 0
          ? (servico.horasIncluidas ?? 1)
          : parsed.data.horas)
      : null;

  const db = getDb();
  const [criado] = await db
    .insert(lancamentosAvulsos)
    .values({
      userId: parsed.data.userId,
      data: parsed.data.data,
      servicoId: servico.id,
      quantidade,
      horas: horas == null ? null : horas.toFixed(2),
      descricao: servico.descricao,
      valor: servico.valor,
      tempo: servico.tempo,
      meta: servico.meta,
      bonus: servico.bonus,
      calculo: servico.calculo,
      adicional: servico.adicional,
      horasIncluidas: servico.horasIncluidas,
    })
    .returning({ id: lancamentosAvulsos.id });

  await recordAuditEvent(db, {
    actorId: session.userId,
    action: AUDIT_ACTIONS.COMISSAO_AVULSO_CREATED,
    entityType: "lancamento_avulso",
    entityId: criado?.id ?? null,
    payload: {
      userId: parsed.data.userId,
      data: parsed.data.data,
      descricao: servico.descricao,
      quantidade,
      horas,
    },
  });

  revalidateOSRoutes();
  return { success: true };
}

const removerSchema = z.object({
  userId: z.string().uuid(),
  lancamentoId: z.string().uuid(),
});

export async function removeLancamentoAvulsoAction(
  raw: z.infer<typeof removerSchema>,
): Promise<ComissaoActionResult> {
  const parsed = removerSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Não foi possível remover o lançamento." };

  const db = getDb();
  const [lancamento] = await db
    .select({ data: lancamentosAvulsos.data })
    .from(lancamentosAvulsos)
    .where(
      and(
        eq(lancamentosAvulsos.id, parsed.data.lancamentoId),
        eq(lancamentosAvulsos.userId, parsed.data.userId),
      ),
    )
    .limit(1);
  if (!lancamento) return { success: false, message: "Lançamento não encontrado." };

  let session;
  try {
    session = await sessaoDoLancamento(parsed.data.userId, lancamento.data);
  } catch {
    return SEM_PERMISSAO;
  }
  if (!session) return SEM_PERMISSAO;

  if (await diaJaAprovado(parsed.data.userId, lancamento.data)) return DIA_APROVADO;

  const removidos = await db
    .delete(lancamentosAvulsos)
    .where(
      and(
        eq(lancamentosAvulsos.id, parsed.data.lancamentoId),
        eq(lancamentosAvulsos.userId, parsed.data.userId),
      ),
    )
    .returning({ id: lancamentosAvulsos.id, descricao: lancamentosAvulsos.descricao });

  if (removidos.length === 0) {
    return { success: false, message: "Lançamento não encontrado." };
  }

  await recordAuditEvent(db, {
    actorId: session.userId,
    action: AUDIT_ACTIONS.COMISSAO_AVULSO_REMOVED,
    entityType: "lancamento_avulso",
    entityId: parsed.data.lancamentoId,
    payload: { descricao: removidos[0]?.descricao ?? null, data: lancamento.data },
  });

  revalidateOSRoutes();
  return { success: true };
}

const ajusteSchema = z.object({
  descricao: z.string().trim().min(2, "Descreva o ajuste").max(120),
  valor: z.coerce
    .number()
    .refine((valor) => Number.isFinite(valor) && valor !== 0, "Informe o valor do ajuste")
    .refine((valor) => Math.abs(valor) <= 100000, "Valor do ajuste muito alto"),
});

const aprovarSchema = diaSchema.extend({
  ajustes: z.array(ajusteSchema).max(20).default([]),
});

/** Admin aprova o dia: grava a conta do momento e o dia entra no saldo a pagar. */
export async function aprovarDiaAction(
  raw: z.input<typeof aprovarSchema>,
): Promise<ComissaoActionResult> {
  const parsed = aprovarSchema.safeParse(raw);
  if (!parsed.success) {
    const mensagem = parsed.error.issues[0]?.message;
    return { success: false, message: mensagem ?? "Não foi possível aprovar o dia." };
  }

  let session;
  try {
    session = await requireRole(["admin"]);
  } catch {
    return SEM_PERMISSAO;
  }

  const { userId, data } = parsed.data;
  if (data >= getSaoPauloIsoDate()) {
    return { success: false, message: "Só dá para aprovar um dia depois que ele terminar." };
  }

  const { fechamento, vaosSemFolhas } = await calcularFechamentoDia(userId, data);
  // Aprovado e pago assim, o vão sairia da lista de pendências sem ter sido pago.
  if (vaosSemFolhas > 0) {
    return {
      success: false,
      message: "Há vão sem número de folhas neste dia. Informe as folhas antes de aprovar.",
    };
  }
  const ajustes = parsed.data.ajustes.map((ajuste) => ({
    descricao: ajuste.descricao,
    valor: reaisFromCents(centsFromReais(ajuste.valor)),
  }));
  const totalCentavos =
    centsFromReais(fechamento.total) +
    ajustes.reduce((soma, ajuste) => soma + centsFromReais(ajuste.valor), 0);
  if (totalCentavos < 0) {
    return { success: false, message: "O total do dia não pode ficar negativo." };
  }

  const db = getDb();
  const inseridos = await db
    .insert(comissaoDias)
    .values({
      userId,
      data,
      linhas: fechamento.linhas,
      ajustes,
      total: reaisFromCents(totalCentavos).toFixed(2),
      status: "aprovado",
      aprovadoPor: session.userId,
    })
    .onConflictDoNothing()
    .returning({ userId: comissaoDias.userId });

  if (inseridos.length === 0) return { success: false, message: "Este dia já foi aprovado." };

  await recordAuditEvent(db, {
    actorId: session.userId,
    action: AUDIT_ACTIONS.COMISSAO_DIA_APROVADO,
    entityType: "comissao_dia",
    entityId: userId,
    payload: { data, total: reaisFromCents(totalCentavos), ajustes },
  });

  revalidateOSRoutes();
  return { success: true };
}

/** Desfaz a aprovação de um dia ainda não pago, para corrigir lançamentos. */
export async function reabrirDiaAction(
  raw: z.infer<typeof diaSchema>,
): Promise<ComissaoActionResult> {
  const parsed = diaSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Dia inválido." };

  let session;
  try {
    session = await requireRole(["admin"]);
  } catch {
    return SEM_PERMISSAO;
  }

  const db = getDb();
  const removidos = await db
    .delete(comissaoDias)
    .where(
      and(
        eq(comissaoDias.userId, parsed.data.userId),
        eq(comissaoDias.data, parsed.data.data),
        eq(comissaoDias.status, "aprovado"),
      ),
    )
    .returning({ total: comissaoDias.total });

  if (removidos.length === 0) {
    return { success: false, message: "Só dá para reabrir um dia aprovado e ainda não pago." };
  }

  await recordAuditEvent(db, {
    actorId: session.userId,
    action: AUDIT_ACTIONS.COMISSAO_DIA_REABERTO,
    entityType: "comissao_dia",
    entityId: parsed.data.userId,
    payload: { data: parsed.data.data, total: removidos[0]?.total ?? null },
  });

  revalidateOSRoutes();
  return { success: true };
}

const pagamentoSchema = z.object({
  userId: z.string().uuid(),
  observacao: z.string().trim().max(500).optional(),
});

/** Paga todos os dias aprovados do instalador de uma vez. */
export async function registrarPagamentoAction(
  raw: z.infer<typeof pagamentoSchema>,
): Promise<ComissaoActionResult> {
  const parsed = pagamentoSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Pagamento inválido." };

  let session;
  try {
    session = await requireRole(["admin"]);
  } catch {
    return SEM_PERMISSAO;
  }

  const { userId } = parsed.data;
  const observacao = parsed.data.observacao || null;
  const db = getDb();

  let resultado: { pagamentoId: string; total: number; dias: string[] } | null = null;
  await db.transaction(async (tx) => {
    const dias = await tx
      .select({ data: comissaoDias.data, total: comissaoDias.total })
      .from(comissaoDias)
      .where(and(eq(comissaoDias.userId, userId), eq(comissaoDias.status, "aprovado")))
      .for("update");
    if (dias.length === 0) return;

    const totalCentavos = dias.reduce((soma, dia) => soma + centsFromReais(dia.total), 0);
    const [pagamento] = await tx
      .insert(comissaoPagamentos)
      .values({
        userId,
        total: reaisFromCents(totalCentavos).toFixed(2),
        pagoPor: session.userId,
        observacao,
      })
      .returning({ id: comissaoPagamentos.id });

    await tx
      .update(comissaoDias)
      .set({ status: "pago", pagamentoId: pagamento.id })
      // Só os dias somados acima: um dia aprovado no meio do caminho fica para o próximo pagamento.
      .where(
        and(
          eq(comissaoDias.userId, userId),
          eq(comissaoDias.status, "aprovado"),
          inArray(
            comissaoDias.data,
            dias.map((dia) => dia.data),
          ),
        ),
      );

    resultado = {
      pagamentoId: pagamento.id,
      total: reaisFromCents(totalCentavos),
      dias: dias.map((dia) => dia.data),
    };

    await recordAuditEvent(tx, {
      actorId: session.userId,
      action: AUDIT_ACTIONS.COMISSAO_PAGAMENTO_REGISTRADO,
      entityType: "comissao_pagamento",
      entityId: pagamento.id,
      payload: { userId, total: resultado.total, dias: resultado.dias, observacao },
    });
  });

  if (!resultado) return { success: false, message: "Nenhum dia aprovado para pagar." };

  revalidateOSRoutes();
  return { success: true };
}

const folhasSchema = z.object({
  osId: z.string().uuid(),
  itemId: z.string().min(1),
  folhas: z.coerce.number().int().min(1).max(200),
  alturaFolha: alturaFolhaSchema.optional(),
});

/** Admin preenche as folhas de um vão medido antes de a medição pedir esse dado. */
export async function informarFolhasVaoAction(
  raw: z.input<typeof folhasSchema>,
): Promise<ComissaoActionResult> {
  const parsed = folhasSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Informe o número de folhas (1 a 200)." };

  let session;
  try {
    session = await requireRole(["admin"]);
  } catch {
    return SEM_PERMISSAO;
  }

  const resultado = await gravarFolhasVao({ ...parsed.data, actorId: session.userId });
  if (!resultado.ok) return { success: false, message: resultado.message };

  revalidateOSRoutes();
  return { success: true };
}
