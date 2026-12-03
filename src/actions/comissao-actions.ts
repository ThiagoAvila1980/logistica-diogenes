"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { diasInstalador, lancamentosAvulsos, measurements } from "@/db/schema";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { hasAnyRole } from "@/lib/auth/permissions";
import { requireRole } from "@/lib/auth/require-role";
import {
  campoAvulso,
  isDeslocamentoCarro,
} from "@/lib/comissao/regras";
import { servicoAvulsoPorId } from "@/lib/data/comissao";
import { getDb } from "@/lib/db";
import { isAgendaIsoDate } from "@/lib/installation/agenda";
import { revalidateOSRoutes } from "@/lib/revalidate";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

export type ComissaoActionResult =
  | { success: true }
  | { success: false; message: string };

async function instaladorDoLancamento(userId: string) {
  const session = await requireRole(["admin", "gerente", "instalador"]);
  const gestor = hasAnyRole(session.roles, ["admin", "gerente"]);
  if (!gestor && session.userId !== userId) {
    return null;
  }
  return session;
}

const diaSchema = z.object({
  userId: z.string().uuid(),
  data: z.string().refine(isAgendaIsoDate, "Data inválida"),
});

const carroSchema = diaSchema.extend({
  deslocamentoCarro: z.boolean(),
});

const lancamentoSchema = diaSchema.extend({
  servicoId: z.string().uuid(),
  quantidade: z.coerce.number().int().min(1).max(999).default(1),
  horas: z.coerce.number().min(0).max(24).optional(),
});

export async function setDeslocamentoCarroAction(
  raw: z.infer<typeof carroSchema>,
): Promise<ComissaoActionResult> {
  const parsed = carroSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Não foi possível salvar o carro." };

  let session;
  try {
    session = await instaladorDoLancamento(parsed.data.userId);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }
  if (!session) return { success: false, message: "Sem permissão para esta ação" };

  const db = getDb();
  await db
    .insert(diasInstalador)
    .values({
      userId: parsed.data.userId,
      data: parsed.data.data,
      deslocamentoCarro: parsed.data.deslocamentoCarro,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [diasInstalador.userId, diasInstalador.data],
      set: {
        deslocamentoCarro: parsed.data.deslocamentoCarro,
        updatedAt: new Date(),
      },
    });

  await recordAuditEvent(db, {
    actorId: session.userId,
    action: AUDIT_ACTIONS.COMISSAO_CARRO_UPDATED,
    entityType: "dia_instalador",
    entityId: parsed.data.userId,
    payload: {
      data: parsed.data.data,
      deslocamentoCarro: parsed.data.deslocamentoCarro,
    },
  });

  revalidateOSRoutes();
  return { success: true };
}

export async function addLancamentoAvulsoAction(
  raw: z.infer<typeof lancamentoSchema>,
): Promise<ComissaoActionResult> {
  const parsed = lancamentoSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Não foi possível lançar o serviço." };

  let session;
  try {
    session = await instaladorDoLancamento(parsed.data.userId);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }
  if (!session) return { success: false, message: "Sem permissão para esta ação" };

  const servico = await servicoAvulsoPorId(parsed.data.servicoId);
  if (!servico || isDeslocamentoCarro(servico.descricao)) {
    return { success: false, message: "Serviço avulso não encontrado." };
  }

  const campo = campoAvulso(servico.descricao);
  const quantidade = campo === "horas" ? 1 : parsed.data.quantidade;
  const horas =
    campo === "horas"
      ? (parsed.data.horas == null || parsed.data.horas <= 0 ? 2 : parsed.data.horas)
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

  let session;
  try {
    session = await instaladorDoLancamento(parsed.data.userId);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }
  if (!session) return { success: false, message: "Sem permissão para esta ação" };

  const db = getDb();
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
    payload: { descricao: removidos[0]?.descricao ?? null },
  });

  revalidateOSRoutes();
  return { success: true };
}

const servicoExecutadoSchema = z.object({
  osId: z.string().uuid(),
  itemId: z.string().min(1),
  servicoId: z.string().uuid(),
  executado: z.boolean(),
});

export async function setServicoVaoExecutadoAction(
  raw: z.infer<typeof servicoExecutadoSchema>,
): Promise<ComissaoActionResult> {
  const parsed = servicoExecutadoSchema.safeParse(raw);
  if (!parsed.success) return { success: false, message: "Não foi possível atualizar o serviço." };

  let session;
  try {
    session = await requireRole(["admin", "gerente", "instalador"]);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }

  const { osId, itemId, servicoId, executado } = parsed.data;
  const db = getDb();

  try {
    await db.transaction(async (tx) => {
      const [medicao] = await tx
        .select({ items: measurements.items })
        .from(measurements)
        .where(eq(measurements.id, osId))
        .for("update")
        .limit(1);
      if (!medicao) throw new Error("OS não encontrada");

      const items = (medicao.items ?? []) as MeasurementLineItem[];
      const item = items.find((entrada) => entrada.id === itemId);
      if (!item) throw new Error("Vão não encontrado");

      const gestor = hasAnyRole(session.roles, ["admin", "gerente"]);
      const dono = item.installationProgress?.installerId;
      if (!gestor && dono && dono !== session.userId) {
        throw new Error("Sem permissão para esta ação");
      }

      let achou = false;
      const updated = items.map((entrada) => {
        if (entrada.id !== itemId) return entrada;
        const servicos = (entrada.servicos ?? []).map((servico) => {
          if (servico.servicoId !== servicoId) return servico;
          achou = true;
          return { ...servico, executado };
        });
        return { ...entrada, servicos };
      });
      if (!achou) throw new Error("Serviço não encontrado neste vão");

      await tx
        .update(measurements)
        .set({ items: updated, updatedAt: new Date() })
        .where(eq(measurements.id, osId));

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.INSTALLATION_SERVICO_EXECUTADO,
        measurementId: osId,
        itemId,
        payload: { servicoId, executado },
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível atualizar o serviço.";
    return { success: false, message };
  }

  revalidateOSRoutes(osId);
  return { success: true };
}
