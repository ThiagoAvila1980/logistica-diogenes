"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { lancamentosAvulsos } from "@/db/schema";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { hasAnyRole } from "@/lib/auth/permissions";
import { requireRole } from "@/lib/auth/require-role";
import { campoAvulso } from "@/lib/comissao/regras";
import { servicoAvulsoPorId } from "@/lib/data/comissao";
import { getDb } from "@/lib/db";
import { getSaoPauloIsoDate, isAgendaIsoDate } from "@/lib/installation/agenda";
import { revalidateOSRoutes } from "@/lib/revalidate";

export type ComissaoActionResult =
  | { success: true }
  | { success: false; message: string };

const SEM_PERMISSAO: ComissaoActionResult = {
  success: false,
  message: "Sem permissão para esta ação",
};

/** Gestor lança para qualquer instalador; o instalador só para si e até hoje. */
async function sessaoDoLancamento(userId: string, data: string) {
  const session = await requireRole(["admin", "gerente", "instalador"]);
  const gestor = hasAnyRole(session.roles, ["admin", "gerente"]);
  if (gestor) return session;
  if (session.userId !== userId) return null;
  if (data > getSaoPauloIsoDate()) return null;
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
