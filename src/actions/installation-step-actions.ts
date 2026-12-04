"use server";

import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { AUDIT_ACTIONS, stepCheckAction } from "@/lib/audit/actions";
import { revalidateOSRoutes } from "@/lib/revalidate";
import { getDb } from "@/lib/db";
import { installationLogs, measurements, statusHistory, type OsStatus } from "@/db/schema";
import { requireRole } from "@/lib/auth/require-role";
import { getServiceOrderById } from "@/lib/data/orders";
import { canOperateInstallationModule } from "@/lib/transport-gates";
import {
  aggregateCuttingStepsFromItems,
  aggregateInstallationStepsFromItems,
  effectiveCuttingSteps,
  isInstallationOrLater,
  isVaoInstallationStepsComplete,
} from "@/lib/workflow/aggregates";
import { WorkflowActionError } from "@/lib/workflow/errors";
import { logger } from "@/lib/logger";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";
import { recordVaoStepCompletion } from "@/lib/performance/scoring";
import { parsePhotoFiles, saveUploadedFiles } from "@/lib/upload/save-files";
import { applyInstallationStepPhotos } from "@/lib/installation/apply-installation-step-photos";
import {
  osCloseOnVaoConfirmed,
  osReopenOnVaoUnchecked,
} from "@/lib/installation/os-conclusion";
import { loadEspelhoTipoIds } from "@/lib/data/espelho-tipos";
import { listMeasurementLookups } from "@/lib/data/lookups";
import { applyComissaoPeca } from "@/lib/comissao/peca";
import { installationStepApplies } from "@/lib/workflow/espelho-vao";

export type UpdateInstallationStepResult =
  | { success: true }
  | { success: false; message: string; reason?: "gate_locked" };

export type CompleteInstallationVaoResult =
  | { success: true; osConcludedAt?: string }
  | { success: false; message: string };

// ─── Action: atualizar etapa de instalação por vão ───────────────────────────

const installationStepEnum = z.enum(["estrutural", "vidros", "acabamento"]);

const updateItemInstallationStepSchema = z.object({
  osId: z.string().uuid(),
  itemId: z.string().min(1),
  step: installationStepEnum,
  done: z.boolean(),
  photoUrls: z.array(z.string().min(1)).min(1).optional(),
});

export async function updateItemInstallationStepAction(
  raw: z.infer<typeof updateItemInstallationStepSchema>,
): Promise<UpdateInstallationStepResult> {
  const parsed = updateItemInstallationStepSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("[updateItemInstallationStepAction] validação falhou", parsed.error.flatten());
    return { success: false, message: "Requisição inválida. Recarregue a página e tente novamente." };
  }

  let session;
  try {
    session = await requireRole(["admin", "gerente", "instalador"]);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }

  const { osId, itemId, step, done, photoUrls } = parsed.data;

  try {
    const order = await getServiceOrderById(osId);
    if (!order) return { success: false, message: "OS não encontrada" };

    const db = getDb();
    const espelhoTipoIds = await loadEspelhoTipoIds();
    const isLatePhase = isInstallationOrLater(order.status);

    // Leitura + escrita na mesma transação com lock de linha (FOR UPDATE),
    // evitando lost update quando dois operadores editam vãos da mesma OS.
    await db.transaction(async (tx) => {
      const [meas] = await tx
        .select({ items: measurements.items, etapa: measurements.etapa })
        .from(measurements)
        .where(eq(measurements.id, osId))
        .for("update")
        .limit(1);

      if (!meas) throw new WorkflowActionError("OS não encontrada");

      const items = (meas.items as MeasurementLineItem[]) ?? [];
      const cuttingSteps = effectiveCuttingSteps(
        aggregateCuttingStepsFromItems(items, espelhoTipoIds),
        isLatePhase,
      );

      if (!canOperateInstallationModule(order.status, cuttingSteps)) {
        throw new WorkflowActionError(
          "Aguardando conclusão do corte para liberar instalação",
        );
      }

      const item = items.find((i) => i.id === itemId);
      if (!item) throw new WorkflowActionError("Vão não encontrado");
      if (!installationStepApplies(item, step, espelhoTipoIds)) {
        throw new WorkflowActionError("Esta etapa não se aplica a vão de espelho");
      }

      // Verifica gate por vão ao marcar como feito
      if (done) {
        const cut = item.cuttingProgress ?? { corte: false, embalagem: false, acessorios: false, vidros: false };
        const trans = item.transportProgress ?? { perfilEstrutural: false, perfilTotal: false, acessorios: false, vidros: false };

        if (step === "estrutural") {
          const estruturalOk = cut.corte || isLatePhase;
          if (!estruturalOk) {
            throw new WorkflowActionError(
              "Aguardando corte deste vão ser concluído",
              "gate_locked",
            );
          }
        }

        if (step === "vidros") {
          const vidrosOk = trans.vidros || isLatePhase;
          if (!vidrosOk) {
            throw new WorkflowActionError(
              "Aguardando entrega dos vidros pelo motorista",
              "gate_locked",
            );
          }
        }

        if (step === "acabamento") {
          const inst = item.installationProgress ?? { estrutural: false, vidros: false, acabamento: false };
          const acabamentoOk = inst.vidros || isLatePhase;
          if (!acabamentoOk) {
            throw new WorkflowActionError(
              "Aguardando instalação dos vidros deste vão",
              "gate_locked",
            );
          }
        }
      }

      // Atualiza o item no JSONB
      let wasConcluded = false;
      const updatedItems = items.map((i) => {
        if (i.id !== itemId) return i;
        const prev = i.installationProgress ?? { estrutural: false, vidros: false, acabamento: false };
        wasConcluded = prev.concluido === true;
        if (done && photoUrls?.length) {
          return applyInstallationStepPhotos(i, step, photoUrls);
        }
        const next = { ...prev, [step]: done };
        if (!done) {
          next.concluido = false;
        }
        return { ...i, installationProgress: next };
      });

      const now = new Date();
      const etapa = meas.etapa as OsStatus;
      let restoreStatus: OsStatus = "transporte_perfil";
      if (!done && etapa === "concluido") {
        const [lastClose] = await tx
          .select({ fromStatus: statusHistory.fromStatus })
          .from(statusHistory)
          .where(
            and(
              eq(statusHistory.measurementId, osId),
              eq(statusHistory.toStatus, "concluido"),
            ),
          )
          .orderBy(desc(statusHistory.createdAt))
          .limit(1);
        if (lastClose) restoreStatus = lastClose.fromStatus;
      }
      const reopenTo =
        !done
          ? osReopenOnVaoUnchecked({
              etapa,
              items: updatedItems,
              restoreStatus,
            })
          : null;

      await tx
        .update(measurements)
        .set({
          items: updatedItems,
          updatedAt: now,
          ...(reopenTo ? { etapa: reopenTo, concludedAt: null } : {}),
        })
        .where(eq(measurements.id, osId));

      if (reopenTo) {
        await tx.insert(statusHistory).values({
          measurementId: osId,
          fromStatus: etapa,
          toStatus: reopenTo,
          changedById: session.userId,
          metadata: { source: "installation_reopen" },
        });
        await recordAuditEvent(tx, {
          actorId: session.userId,
          action: AUDIT_ACTIONS.OS_STAGE_CHANGED,
          measurementId: osId,
          payload: {
            fromStatus: etapa,
            toStatus: reopenTo,
            source: "installation_reopen",
            concludedAt: null,
          },
        });
      }

      // Sincroniza o aggregate no installation_logs
      const newAggregate = aggregateInstallationStepsFromItems(
        updatedItems,
        espelhoTipoIds,
      );

      const [existingLog] = await tx
        .select({ id: installationLogs.id })
        .from(installationLogs)
        .where(eq(installationLogs.idMedicao, osId))
        .limit(1);

      const logFields = {
        instalacaoEstruturalFeita: newAggregate.instalacaoEstruturalFeita,
        instalacaoVidrosFeita: newAggregate.instalacaoVidrosFeita,
        instalacaoAcabamentoFeito: newAggregate.instalacaoAcabamentoFeito,
      };

      if (existingLog) {
        await tx.update(installationLogs).set(logFields).where(eq(installationLogs.id, existingLog.id));
      } else {
        await tx.insert(installationLogs).values({ idMedicao: osId, ...logFields });
      }

      // Reverte pontuação se o vão estava confirmado e alguma etapa foi desmarcada
      if (wasConcluded && !done) {
        const updatedItem = updatedItems.find((i) => i.id === itemId);
        await recordVaoStepCompletion(tx, {
          userId: updatedItem?.installationProgress?.installerId,
          measurementId: osId,
          itemId,
          eventType: "instalacao_vao",
          idTipoEnvidracamento: updatedItem?.idTipoEnvidracamento,
          done: false,
        });
      }

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: stepCheckAction("installation", done),
        measurementId: osId,
        itemId,
        payload: { step, done, photoUrls: photoUrls ?? null },
      });
    });

    revalidateOSRoutes(osId);
    return { success: true };
  } catch (err) {
    if (err instanceof WorkflowActionError) {
      return {
        success: false,
        message: err.message,
        reason: err.reason === "gate_locked" ? "gate_locked" : undefined,
      };
    }
    logger.error("updateItemInstallationStep failed", { osId, itemId, step, err });
    return { success: false, message: "Erro ao atualizar etapa de instalação" };
  }
}

const completeStepPhotoFieldsSchema = z.object({
  osId: z.string().uuid(),
  itemId: z.string().min(1),
  step: installationStepEnum,
});

export type CompleteInstallationStepWithPhotosResult =
  | { success: true; photoUrls: string[] }
  | { success: false; message: string; reason?: "gate_locked" };

export async function completeInstallationStepWithPhotosAction(
  formData: FormData,
): Promise<CompleteInstallationStepWithPhotosResult> {
  try {
    await requireRole(["admin", "gerente", "instalador"]);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }

  const parsed = completeStepPhotoFieldsSchema.safeParse({
    osId: formData.get("osId"),
    itemId: formData.get("itemId"),
    step: formData.get("step"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message: "Requisição inválida. Recarregue a página e tente novamente.",
    };
  }

  const files = parsePhotoFiles(formData);
  if (files.length === 0) {
    return { success: false, message: "Envie ao menos uma foto para concluir a etapa." };
  }

  const { osId, itemId, step } = parsed.data;
  const { urls, errors } = await saveUploadedFiles(files, "installation", osId);
  if (urls.length === 0) {
    return {
      success: false,
      message: errors.join("; ") || "Falha ao salvar as fotos",
    };
  }

  const result = await updateItemInstallationStepAction({
    osId,
    itemId,
    step,
    done: true,
    photoUrls: urls,
  });

  if (!result.success) return result;
  return { success: true, photoUrls: urls };
}

// ─── Action: confirmar conclusão de vão na instalação ────────────────────────

const completeInstallationVaoSchema = z.object({
  osId: z.string().uuid(),
  itemId: z.string().min(1),
  /** Serviços do vão que o instalador confirmou. Os demais ficam como não feitos. */
  servicosExecutados: z.array(z.string().uuid()).max(20).optional(),
});

export async function completeInstallationVaoAction(
  raw: z.infer<typeof completeInstallationVaoSchema>,
): Promise<CompleteInstallationVaoResult> {
  const parsed = completeInstallationVaoSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, message: "Requisição inválida. Recarregue a página e tente novamente." };
  }

  let session;
  try {
    session = await requireRole(["admin", "gerente", "instalador"]);
  } catch {
    return { success: false, message: "Sem permissão para esta ação" };
  }

  const { osId, itemId, servicosExecutados } = parsed.data;

  try {
    const order = await getServiceOrderById(osId);
    if (!order) return { success: false, message: "OS não encontrada" };

    const db = getDb();
    const espelhoTipoIds = await loadEspelhoTipoIds();
    const lookupsComissao = await listMeasurementLookups();
    const isLatePhase = isInstallationOrLater(order.status);
    let osConcludedAt: string | undefined;

    await db.transaction(async (tx) => {
      const [meas] = await tx
        .select({ items: measurements.items, etapa: measurements.etapa })
        .from(measurements)
        .where(eq(measurements.id, osId))
        .for("update")
        .limit(1);

      if (!meas) throw new WorkflowActionError("OS não encontrada");

      const items = (meas.items as MeasurementLineItem[]) ?? [];
      const cuttingSteps = effectiveCuttingSteps(
        aggregateCuttingStepsFromItems(items, espelhoTipoIds),
        isLatePhase,
      );

      if (!canOperateInstallationModule(order.status, cuttingSteps)) {
        throw new WorkflowActionError(
          "Aguardando conclusão do corte para liberar instalação",
        );
      }

      const item = items.find((i) => i.id === itemId);
      if (!item) throw new WorkflowActionError("Vão não encontrado");

      if (!isVaoInstallationStepsComplete(item, espelhoTipoIds)) {
        throw new WorkflowActionError(
          "Conclua todas as fases do vão antes de confirmar",
        );
      }

      if (item.installationProgress?.concluido === true) {
        throw new WorkflowActionError("Este vão já foi concluído");
      }

      // App em cache antigo não envia a confirmação: sem ela os serviços ficariam
      // como não feitos e sem pagamento.
      if ((item.servicos?.length ?? 0) > 0 && !servicosExecutados) {
        throw new WorkflowActionError(
          "Recarregue a página para confirmar os serviços do vão",
        );
      }

      const now = new Date();
      const executados = servicosExecutados ? new Set(servicosExecutados) : null;
      const updatedItems = items.map((i) => {
        if (i.id !== itemId) return i;
        const prev = i.installationProgress ?? { estrutural: false, vidros: false, acabamento: false };
        // OS medida antes da comissão: o preço entra agora, com o catálogo atual.
        const comPreco = i.comissaoPeca
          ? i
          : applyComissaoPeca(i, lookupsComissao.tipoEnvidracamento);
        return {
          ...comPreco,
          servicos: comPreco.servicos?.map((servico) => ({
            ...servico,
            executado: executados
              ? executados.has(servico.servicoId)
              : servico.executado === true,
          })),
          installationProgress: {
            ...prev,
            concluido: true,
            concluidoEm: now.toISOString(),
            // Garante atribuição ao quem concluiu (filtro de /concluded).
            installerId: prev.installerId ?? session.userId,
          },
        };
      });
      const close = osCloseOnVaoConfirmed({
        etapa: meas.etapa as OsStatus,
        items: updatedItems,
        now,
      });
      if (close) osConcludedAt = close.concludedAt.toISOString();

      await tx
        .update(measurements)
        .set({
          items: updatedItems,
          updatedAt: now,
          ...(close
            ? { etapa: "concluido" as const, concludedAt: close.concludedAt }
            : {}),
        })
        .where(eq(measurements.id, osId));

      if (close) {
        await tx.insert(statusHistory).values({
          measurementId: osId,
          fromStatus: close.fromStatus,
          toStatus: "concluido",
          changedById: session.userId,
          metadata: { source: "installation_complete" },
        });
        await recordAuditEvent(tx, {
          actorId: session.userId,
          action: AUDIT_ACTIONS.OS_STAGE_CHANGED,
          measurementId: osId,
          payload: {
            fromStatus: close.fromStatus,
            toStatus: "concluido",
            source: "installation_complete",
            concludedAt: close.concludedAt.toISOString(),
          },
        });
      }

      const updatedItem = updatedItems.find((i) => i.id === itemId);
      await recordVaoStepCompletion(tx, {
        userId: updatedItem?.installationProgress?.installerId,
        measurementId: osId,
        itemId,
        eventType: "instalacao_vao",
        idTipoEnvidracamento: updatedItem?.idTipoEnvidracamento,
        done: true,
      });

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.INSTALLATION_VAO_COMPLETED,
        measurementId: osId,
        itemId,
        payload: { concluido: true, osConcludedAt: osConcludedAt ?? null },
      });
    });

    revalidateOSRoutes(osId);
    return { success: true, osConcludedAt };
  } catch (err) {
    if (err instanceof WorkflowActionError) {
      return { success: false, message: err.message };
    }
    logger.error("completeInstallationVao failed", { osId, itemId, err });
    return { success: false, message: "Erro ao concluir vão" };
  }
}
