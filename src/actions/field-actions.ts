"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { revalidateOSRoutes } from "@/lib/revalidate";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { measurements } from "@/db/schema";
import { measurementItemsSchema } from "@/lib/workflow/schemas";
import { notifyMedidorsOnMeasurementCreated } from "@/lib/notifications/notify-measurer";
import { parseBrDate } from "@/lib/date-format";
import { aggregateMeasurementPhotos } from "@/lib/measurement/item-photos";
import { sortMeasurementItemsOldestFirst } from "@/lib/measurement/item-order";
import { getVaoNumber } from "@/lib/measurement/vao-item-subtitle";
import { listMeasurementLookups } from "@/lib/data/lookups";
import {
  applyComissaoPeca,
  applyServicosCatalogo,
  vaoSemFolhas,
} from "@/lib/comissao/peca";
import { persistMeasurementDrawings } from "@/lib/upload/save-base64-image";
import { parsePdfFileField } from "@/lib/upload/pdf-file-field";
import { getOrderDisplayNumber } from "@/lib/order-display";
import { mergeMeasurementItemsOnConflict } from "@/lib/measurement/merge-on-conflict";
import { mergePreservingSentToCutting } from "@/lib/measurement/merge-preserving-sent-to-cutting";
import {
  collectMeasurementFileUrls,
  purgeAllOsFiles,
} from "@/lib/upload/purge-os-files";
import { hasRole } from "@/lib/auth/permissions";
import { requireRole } from "@/lib/auth/require-role";
import { authErrorMessage } from "@/lib/auth/auth-error";
import { recordWorkEvent } from "@/lib/performance/scoring";
import { generateServiceOrderNumber } from "@/actions/service-order";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import {
  FINAL_MEASUREMENT_TYPE,
  ORCAMENTO_MEASUREMENT_TYPE,
  getMeasurementActionErrorMessage,
  getMeasurementActionLabel,
  isMeasurementActionAllowed,
  isMedicaoPhaseStatus,
  osStatusFromMeasurementType,
} from "@/lib/workflow/measurement-actions";
import { hasRemainingUnsentMeasurementItems } from "@/lib/workflow/aggregates";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";

const saveMeasurementSchema = z.object({
  osId: z.string().uuid(),
  notes: z.string().max(2000).optional(),
  /** ISO string enviado pelo cliente offline para resolução de conflitos */
  clientUpdatedAt: z.string().datetime().optional(),
  /** ID do dispositivo de origem do sync offline */
  deviceId: z.string().max(128).optional(),
});

export type SaveFieldMeasurementResult =
  | { success: true; message: string }
  | { success: false; message: string };

export type CreateMeasurementResult =
  | { success: true; osId: string; number: string }
  | { success: false; message: string };

export type DeleteMeasurementResult =
  | { success: true }
  | { success: false; message: string };

export type ArchiveMeasurementResult =
  | { success: true }
  | { success: false; message: string };

export type UnarchiveMeasurementResult =
  | { success: true }
  | { success: false; message: string };

export type UpdateMeasurementHeaderResult =
  | { success: true }
  | { success: false; message: string };

const createMeasurementSchema = z.object({
  clientName: z.string().min(2, "Nome do cliente obrigatório"),
  clientPhone: z.string().max(20).optional(),
  clientAddress: z.string().max(500).optional(),
  budgetReference: z.string().max(64).optional(),
  description: z.string().max(500).optional(),
  scheduledDate: z
    .string()
    .optional()
    .refine((value) => !value || parseBrDate(value) !== null, {
      message: "Data inválida. Use DD/MM/AAAA.",
    }),
  measurementType: z.enum(["orcamento", "final"]).default("final"),
  priority: z.enum(["normal", "alta", "urgente"]).default("normal"),
});

const updateMeasurementHeaderSchema = z.object({
  osId: z.string().uuid(),
  clientName: z.string().min(2, "Nome do cliente obrigatório"),
  clientPhone: z.string().max(20).optional(),
  clientAddress: z.string().max(500).optional(),
  budgetReference: z.string().max(64).optional(),
});

function parsePriorityField(formData: FormData) {
  const parsed = z
    .object({
      priority: z.enum(["normal", "alta", "urgente"]).default("normal"),
    })
    .safeParse({
      priority: formData.get("priority") || "normal",
    });

  if (!parsed.success) {
    return { priority: "normal" as const };
  }

  return parsed.data;
}

/**
 * Admin cria medição anexando PDF de orçamento.
 * O sistema lê o cabeçalho e captura cliente, telefone e nº do orçamento.
 */
export async function createMeasurementFromPdf(
  formData: FormData,
): Promise<CreateMeasurementResult> {
  let session;
  try {
    session = await requireRole(["admin", "gerente"]);
  } catch (err) {
    return {
      success: false,
      message: authErrorMessage(err) ?? "Sem permissão para criar medição.",
    };
  }

  const pdfFile = parsePdfFileField(formData);

  const parsed = createMeasurementSchema.safeParse({
    clientName: formData.get("clientName"),
    clientPhone: formData.get("clientPhone") || undefined,
    clientAddress: formData.get("clientAddress") || undefined,
    budgetReference: formData.get("budgetReference") || undefined,
    description: formData.get("description") || undefined,
    scheduledDate: formData.get("scheduledDate") || undefined,
    measurementType: formData.get("measurementType") || "final",
    priority: formData.get("priority") || "normal",
  });

  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      message:
        fieldErrors.clientName?.[0] ??
        fieldErrors.scheduledDate?.[0] ??
        "Dados inválidos.",
    };
  }

  const {
    clientName,
    clientPhone,
    clientAddress,
    budgetReference,
    description,
    scheduledDate,
    measurementType,
    priority,
  } = parsed.data;
  const etapa = osStatusFromMeasurementType(measurementType);
  const scheduled = scheduledDate ? parseBrDate(scheduledDate) : null;

  try {
    const db = getDb();
    const number = await generateServiceOrderNumber();

    let pdfHeader: {
      clientName: string | null;
      clientPhone: string | null;
      clientAddress: string | null;
      budgetReference: string | null;
    } = {
      clientName: null,
      clientPhone: null,
      clientAddress: null,
      budgetReference: null,
    };

    const finalBudgetRefInitial = budgetReference?.trim() || null;
    const finalClienteInitial = clientName.trim();
    const finalTelefoneInitial = clientPhone?.trim() || null;
    const finalEnderecoInitial = clientAddress?.trim() || null;

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(measurements)
        .values({
          number,
          type: measurementType,
          status: "pendente",
          etapa,
          priority,
          assignedUserId: null,
          description: description ?? "Medição",
          scheduledDate: scheduled,
          budgetReference: finalBudgetRefInitial,
          cliente: finalClienteInitial,
          telefone: finalTelefoneInitial,
          endereco: finalEnderecoInitial,
          numeroOrcamento: finalBudgetRefInitial,
          photos: [],
        })
        .returning({ id: measurements.id, number: measurements.number });

      if (!row) {
        throw new Error("Não foi possível criar a medição.");
      }

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_MEASUREMENT_CREATED,
        measurementId: row.id,
        payload: { number: row.number },
      });

      return row;
    });

    if (pdfFile) {
      const { savePdfAndParseHeader } = await import("@/lib/upload/save-pdf");
      const { header, error: parseWarning } = await savePdfAndParseHeader(
        pdfFile,
        created.id,
        { keepLocalCopy: false },
      );
      pdfHeader = header;
      if (parseWarning) {
        console.warn("[createMeasurementFromPdf]", parseWarning);
      }
    }

    const finalBudgetRef =
      budgetReference?.trim() ||
      pdfHeader.budgetReference?.trim() ||
      null;

    const finalCliente =
      clientName.trim() || pdfHeader.clientName?.trim() || clientName;
    const finalTelefone =
      clientPhone?.trim() || pdfHeader.clientPhone?.trim() || null;
    const finalEndereco =
      clientAddress?.trim() || pdfHeader.clientAddress?.trim() || null;

    await db
      .update(measurements)
      .set({
        budgetReference: finalBudgetRef,
        numeroOrcamento: finalBudgetRef,
        cliente: finalCliente,
        telefone: finalTelefone,
        endereco: finalEndereco,
        sourcePdfUrl: null,
        updatedAt: new Date(),
      })
      .where(eq(measurements.id, created.id));

    void notifyMedidorsOnMeasurementCreated({
      osId: created.id,
      osNumber: getOrderDisplayNumber({
        number: created.number,
        budgetReference: finalBudgetRef,
      }),
      clientName: finalCliente,
      clientPhone: finalTelefone,
      budgetReference: finalBudgetRef,
      description: description ?? null,
      scheduledDate: scheduled,
    }).catch((err) =>
      console.error("[createMeasurementFromPdf:notify]", err),
    );

    revalidatePath("/field");
    return {
      success: true,
      osId: created.id,
      number: created.number,
    };
  } catch (error) {
    console.error("[createMeasurementFromPdf]", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Erro ao criar medição",
    };
  }
}

/**
 * Admin/gerente atualiza cabeçalho da medição (cliente, telefone, endereço, nº orçamento).
 */
export async function updateMeasurementHeader(
  formData: FormData,
): Promise<UpdateMeasurementHeaderResult> {
  let session;
  try {
    session = await requireRole(["admin", "gerente"]);
  } catch (err) {
    return {
      success: false,
      message:
        authErrorMessage(err) ?? "Sem permissão para editar dados da medição.",
    };
  }

  const parsed = updateMeasurementHeaderSchema.safeParse({
    osId: formData.get("osId"),
    clientName: formData.get("clientName"),
    clientPhone: formData.get("clientPhone") || undefined,
    clientAddress: formData.get("clientAddress") || undefined,
    budgetReference: formData.get("budgetReference") || undefined,
  });

  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    return {
      success: false,
      message:
        fieldErrors.clientName?.[0] ??
        fieldErrors.osId?.[0] ??
        "Dados inválidos.",
    };
  }

  const { osId, clientName, clientPhone, clientAddress, budgetReference } =
    parsed.data;

  const { getServiceOrderById } = await import("@/lib/data/orders");
  const order = await getServiceOrderById(osId);
  if (!order) {
    return { success: false, message: "Medição não encontrada." };
  }

  const budgetRef = budgetReference?.trim() || null;

  try {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(measurements)
        .set({
          cliente: clientName.trim(),
          telefone: clientPhone?.trim() || null,
          endereco: clientAddress?.trim() || null,
          budgetReference: budgetRef,
          numeroOrcamento: budgetRef,
          updatedAt: new Date(),
        })
        .where(eq(measurements.id, osId));

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_HEADER_UPDATED,
        measurementId: osId,
        payload: {
          clientName: clientName.trim(),
          clientPhone: clientPhone?.trim() || null,
          clientAddress: clientAddress?.trim() || null,
          budgetReference: budgetRef,
        },
      });
    });

    const { revalidateOSRoutes } = await import("@/lib/revalidate");
    revalidateOSRoutes(osId);
    return { success: true };
  } catch (error) {
    console.error("[updateMeasurementHeader]", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Erro ao salvar dados da medição",
    };
  }
}

/**
 * Arquiva medição (soft delete): mantém registro e arquivos; oculta das listas ativas.
 * Apenas admin; idempotente se já arquivada.
 */
export async function archiveMeasurement(
  osId: string,
): Promise<ArchiveMeasurementResult> {
  let session;
  try {
    session = await requireRole(["admin"]);
  } catch (err) {
    return {
      success: false,
      message: authErrorMessage(err) ?? "Sem permissão para arquivar medição.",
    };
  }

  if (!osId || !z.string().uuid().safeParse(osId).success) {
    return { success: false, message: "ID inválido." };
  }

  const { getServiceOrderById } = await import("@/lib/data/orders");
  const order = await getServiceOrderById(osId);
  if (!order) {
    return { success: false, message: "Medição não encontrada." };
  }

  if (order.archivedAt) {
    return { success: true };
  }

  try {
    const db = getDb();
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(measurements)
        .set({ archivedAt: now, updatedAt: now })
        .where(and(eq(measurements.id, osId), isNull(measurements.archivedAt)));

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_MEASUREMENT_ARCHIVED,
        measurementId: osId,
        payload: {
          osNumber: order.number,
        },
      });
    });

    revalidateOSRoutes(osId);

    return { success: true };
  } catch (error) {
    console.error("[archiveMeasurement]", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Erro ao arquivar medição",
    };
  }
}

/**
 * Desarquiva medição: volta a aparecer nas listas ativas.
 * Apenas admin; idempotente se já ativa.
 */
export async function unarchiveMeasurement(
  osId: string,
): Promise<UnarchiveMeasurementResult> {
  let session;
  try {
    session = await requireRole(["admin"]);
  } catch (err) {
    return {
      success: false,
      message: authErrorMessage(err) ?? "Sem permissão para desarquivar medição.",
    };
  }

  if (!osId || !z.string().uuid().safeParse(osId).success) {
    return { success: false, message: "ID inválido." };
  }

  const { getServiceOrderById } = await import("@/lib/data/orders");
  const order = await getServiceOrderById(osId);
  if (!order) {
    return { success: false, message: "Medição não encontrada." };
  }

  if (!order.archivedAt) {
    return { success: true };
  }

  try {
    const db = getDb();
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(measurements)
        .set({ archivedAt: null, updatedAt: now })
        .where(and(eq(measurements.id, osId), isNotNull(measurements.archivedAt)));

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_MEASUREMENT_UNARCHIVED,
        measurementId: osId,
        payload: {
          osNumber: order.number,
        },
      });
    });

    revalidateOSRoutes(osId);

    return { success: true };
  } catch (error) {
    console.error("[unarchiveMeasurement]", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Erro ao desarquivar medição",
    };
  }
}

/**
 * Exclui medição por completo: arquivos no storage + registro (cascade).
 * Apenas admin; permitido em qualquer etapa do fluxo (com confirmação na UI).
 */
export async function deleteMeasurement(
  osId: string,
): Promise<DeleteMeasurementResult> {
  let session;
  try {
    session = await requireRole(["admin"]);
  } catch (err) {
    return {
      success: false,
      message: authErrorMessage(err) ?? "Sem permissão para excluir medição.",
    };
  }

  if (!osId || !z.string().uuid().safeParse(osId).success) {
    return { success: false, message: "ID inválido." };
  }

  const { getServiceOrderById } = await import("@/lib/data/orders");
  const order = await getServiceOrderById(osId);
  if (!order) {
    return { success: false, message: "Medição não encontrada." };
  }

  try {
    const db = getDb();

    const [measRow] = await db
      .select({
        number: measurements.number,
        photos: measurements.photos,
        items: measurements.items,
      })
      .from(measurements)
      .where(eq(measurements.id, osId))
      .limit(1);

    const urls = collectMeasurementFileUrls({
      sourcePdfUrl: order.sourcePdfUrl,
      photos: measRow?.photos ?? [],
      items: measRow?.items ?? [],
    });

    await purgeAllOsFiles(osId, urls);

    await db.transaction(async (tx) => {
      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_MEASUREMENT_DELETED,
        measurementId: osId,
        payload: {
          osNumber: measRow?.number ?? order.number,
        },
      });

      await tx.delete(measurements).where(eq(measurements.id, osId));
    });

    revalidateOSRoutes(osId);

    return { success: true };
  } catch (error) {
    console.error("[deleteMeasurement]", error);
    return {
      success: false,
      message:
        error instanceof Error ? error.message : "Erro ao excluir medição",
    };
  }
}

export async function saveFieldMeasurement(
  formData: FormData,
): Promise<SaveFieldMeasurementResult> {
  let session;
  try {
    session = await requireRole(["admin", "gerente", "medidor"]);
  } catch (err) {
    return { success: false, message: authErrorMessage(err) ?? "Sem permissão para registrar medição." };
  }

  const rawItems = formData.get("items");
  let itemsJson: unknown;
  try {
    itemsJson = typeof rawItems === "string" ? JSON.parse(rawItems) : rawItems;
  } catch {
    return { success: false, message: "Formato de medições inválido." };
  }

  const itemsParsed = measurementItemsSchema.safeParse(itemsJson);
  if (!itemsParsed.success) {
    return {
      success: false,
      message:
        itemsParsed.error.flatten().formErrors[0] ??
        "Informe ao menos uma medição com quantidade, largura e altura.",
    };
  }

  const parsed = saveMeasurementSchema.safeParse({
    osId: formData.get("osId"),
    notes: formData.get("notes") || undefined,
    clientUpdatedAt: formData.get("clientUpdatedAt") || undefined,
    deviceId: formData.get("deviceId") || undefined,
  });
  if (!parsed.success) {
    return { success: false, message: "Dados inválidos." };
  }

  const rawType = formData.get("measurementType");
  const measurementType =
    rawType === ORCAMENTO_MEASUREMENT_TYPE
      ? ORCAMENTO_MEASUREMENT_TYPE
      : FINAL_MEASUREMENT_TYPE;
  const { osId, notes, clientUpdatedAt, deviceId } = parsed.data;
  // Preço da comissão vem do catálogo, nunca do navegador. Vãos já enviados
  // ao corte são preservados pelo merge mais abaixo com a versão do servidor.
  const lookupsComissao = await listMeasurementLookups();
  const ordenados = sortMeasurementItemsOldestFirst(itemsParsed.data);
  const semFolhas = ordenados.findIndex(
    (item) =>
      item.sentToCutting !== true &&
      vaoSemFolhas(item, lookupsComissao.tipoEnvidracamento),
  );
  if (semFolhas >= 0) {
    return {
      success: false,
      message: `Informe o número de folhas do Vão ${getVaoNumber(ordenados[semFolhas], semFolhas)}.`,
    };
  }
  const items = ordenados.map((item) =>
    applyServicosCatalogo(
      applyComissaoPeca(item, lookupsComissao.tipoEnvidracamento),
      lookupsComissao.servicosVao ?? [],
    ),
  );
  const priorityField = parsePriorityField(formData);

  const { getServiceOrderById } = await import("@/lib/data/orders");
  const order = await getServiceOrderById(osId);
  if (!order) {
    return { success: false, message: "OS não encontrada." };
  }

  const dbForGate = getDb();
  const [measForGate] = await dbForGate
    .select({ items: measurements.items })
    .from(measurements)
    .where(eq(measurements.id, osId))
    .limit(1);
  const serverItemsForGate =
    (measForGate?.items as MeasurementLineItem[] | null) ?? [];
  const allowRemainingEdit =
    !order.status.startsWith("medicao") &&
    hasRemainingUnsentMeasurementItems(serverItemsForGate);
  const allowAdminAddVaos =
    !order.status.startsWith("medicao") &&
    hasRole(session.roles, "admin") &&
    measurementType === FINAL_MEASUREMENT_TYPE;

  if (
    !order.status.startsWith("medicao") &&
    !allowRemainingEdit &&
    !allowAdminAddVaos
  ) {
    return {
      success: false,
      message: "Esta OS não está em etapa de medição.",
    };
  }

  const orderContext = {
    etapa: order.status,
    items: serverItemsForGate,
  };

  if (
    !isMeasurementActionAllowed(orderContext, measurementType, {
      addVaosAfterCutting: allowAdminAddVaos && !allowRemainingEdit,
    })
  ) {
    return {
      success: false,
      message: getMeasurementActionErrorMessage(measurementType),
    };
  }

  const typeLabel = getMeasurementActionLabel(measurementType);

  let itemsToSave = items;
  try {
    const persisted = await persistMeasurementDrawings(osId, items);
    itemsToSave = items.map((item) => {
      const p = persisted.find((p) => p.id === item.id);
      return {
        ...item,
        drawingUrl: p?.drawingUrl ?? item.drawingUrl ?? null,
        drawings:
          p?.drawings !== undefined ? p.drawings : (item.drawings ?? undefined),
      };
    });
  } catch (err) {
    return {
      success: false,
      message:
        err instanceof Error ? err.message : "Erro ao salvar desenhos",
    };
  }

  try {
    const db = getDb();

    // Conflito offline: se este salvamento partiu de um snapshot capturado
    // no dispositivo (clientUpdatedAt) antes da última gravação do servidor,
    // outro dispositivo/aba salvou primeiro — mesclar por item em vez de
    // sobrescrever cegamente o que foi criado nesse meio-tempo.
    if (clientUpdatedAt) {
      const [current] = await db
        .select({ items: measurements.items, updatedAt: measurements.updatedAt })
        .from(measurements)
        .where(eq(measurements.id, osId));

      if (current && current.updatedAt > new Date(clientUpdatedAt)) {
        itemsToSave = mergeMeasurementItemsOnConflict(
          itemsToSave,
          current.items ?? [],
        );
      }
    }

    // Com vãos já no corte, o formulário só envia remanescentes — mescla.
    const [currentForMerge] = await db
      .select({ items: measurements.items })
      .from(measurements)
      .where(eq(measurements.id, osId))
      .limit(1);
    const serverItems =
      (currentForMerge?.items as MeasurementLineItem[] | null) ?? [];
    itemsToSave = mergePreservingSentToCutting(itemsToSave, serverItems);

    const photos = aggregateMeasurementPhotos(itemsToSave);
    const preserveEtapa = !isMedicaoPhaseStatus(order.status);

    await db.transaction(async (tx) => {
      await tx
        .update(measurements)
        .set({
          type: measurementType,
          items: itemsToSave,
          notes: notes ?? null,
          photos,
          status: "medida",
          ...(preserveEtapa
            ? {}
            : { etapa: osStatusFromMeasurementType(measurementType) }),
          priority: priorityField.priority,
          clientUpdatedAt: clientUpdatedAt ? new Date(clientUpdatedAt) : null,
          deviceId: deviceId ?? null,
          updatedAt: new Date(),
        })
        .where(eq(measurements.id, osId));

      await recordAuditEvent(tx, {
        actorId: session.userId,
        action: AUDIT_ACTIONS.FIELD_MEASUREMENT_SAVED,
        measurementId: osId,
        payload: {
          type: measurementType,
          itemsCount: itemsToSave.length,
          photosCount: photos.length,
          preservedEtapa: preserveEtapa,
        },
      });

      // Pontuação: medicao ao salvar medição de campo
      if (order.assignedUserId) {
        await recordWorkEvent(tx, {
          userId: order.assignedUserId,
          measurementId: osId,
          itemId: "__os__",
          eventType: "medicao",
        });
      }
    });

    revalidatePath("/field");
    revalidatePath(`/field/${osId}`);
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `${typeLabel} registrada — ${items.length} item(ns).${photos.length ? ` ${photos.length} foto(s) anexada(s).` : ""}`,
    };
  } catch (error) {
    console.error("[saveFieldMeasurement]", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Erro ao salvar medição",
    };
  }
}
