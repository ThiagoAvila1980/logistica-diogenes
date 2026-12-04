import { and, eq, gte, or, sql } from "drizzle-orm";
import { comissaoDias, measurements } from "@/db/schema";
import { AUDIT_ACTIONS } from "@/lib/audit/actions";
import { recordAuditEvent } from "@/lib/audit/record-audit-event";
import { shiftIsoDate } from "@/lib/comissao/datas";
import { informarFolhas } from "@/lib/comissao/folhas";
import { tipoCobraPorFolha, tipoTemFolhaAlta, vaoSemFolhas } from "@/lib/comissao/peca";
import { diaPagamentoVao } from "@/lib/comissao/vao";
import { listMeasurementLookups } from "@/lib/data/lookups";
import { getDb } from "@/lib/db";
import { getSaoPauloIsoDate } from "@/lib/installation/agenda";
import { sortMeasurementItemsOldestFirst } from "@/lib/measurement/item-order";
import { getVaoNumber } from "@/lib/measurement/vao-item-subtitle";
import type { AlturaFolha, MeasurementLineItem } from "@/lib/workflow/schemas";

export type VaoSemFolhas = {
  osId: string;
  itemId: string;
  os: string;
  cliente: string | null;
  vao: number;
  tipo: string;
  largura: number;
  altura: number;
  temFolhaAlta: boolean;
  valorFolha: string | null;
  valorFolhaAlta: string | null;
  /** Preenchido quando o vão já foi concluído e o dia ainda não foi pago. */
  conclusao: { dia: string; installerId: string; diaAprovado: boolean } | null;
};

/**
 * Vãos cobrados por folha que estão sem o número de folhas: os ainda não
 * concluídos (fora de OS arquivada) e os concluídos que ainda podem ser pagos,
 * nos últimos `janela` dias ou no `diaAberto` na tela. O dia na tela entra sempre,
 * porque um vão sem folhas impede a aprovação dele.
 */
export async function carregarVaosSemFolhas(
  diaAberto?: string,
  janela = 60,
): Promise<VaoSemFolhas[]> {
  const db = getDb();
  const { tipoEnvidracamento: tipos } = await listMeasurementLookups();
  const idsPorFolha = tipos.filter(tipoCobraPorFolha).map((tipo) => tipo.id);
  if (idsPorFolha.length === 0) return [];

  const desde = shiftIsoDate(getSaoPauloIsoDate(), -janela);
  const [medicoes, registros] = await Promise.all([
    db
      .select({
        id: measurements.id,
        number: measurements.number,
        cliente: measurements.cliente,
        items: measurements.items,
        archivedAt: measurements.archivedAt,
      })
      .from(measurements)
      .where(
        sql`exists (
          select 1 from jsonb_array_elements(
            case when jsonb_typeof(${measurements.items}) = 'array'
              then ${measurements.items} else '[]'::jsonb end
          ) as vao
          where vao->>'idTipoEnvidracamento' in (${sql.join(
            idsPorFolha.map((id) => sql`${id}`),
            sql`, `,
          )})
          and vao->>'folhas' is null
        )`,
      ),
    db
      .select({ userId: comissaoDias.userId, data: comissaoDias.data, status: comissaoDias.status })
      .from(comissaoDias)
      .where(
        or(
          gte(comissaoDias.data, desde),
          diaAberto ? eq(comissaoDias.data, diaAberto) : undefined,
        ),
      ),
  ]);

  const statusDoDia = new Map(registros.map((row) => [`${row.userId}|${row.data}`, row.status]));
  const pendentes: VaoSemFolhas[] = [];

  for (const medicao of medicoes) {
    const items = sortMeasurementItemsOldestFirst((medicao.items ?? []) as MeasurementLineItem[]);
    items.forEach((item, index) => {
      if (!vaoSemFolhas(item, tipos)) return;
      const tipo = tipos.find((option) => option.id === item.idTipoEnvidracamento)!;

      const progress = item.installationProgress;
      let conclusao: VaoSemFolhas["conclusao"] = null;
      if (progress?.concluido) {
        const dia = diaPagamentoVao(progress);
        if (!dia || !progress.installerId || (dia < desde && dia !== diaAberto)) return;
        const status = statusDoDia.get(`${progress.installerId}|${dia}`);
        if (status === "pago") return;
        conclusao = { dia, installerId: progress.installerId, diaAprovado: status === "aprovado" };
      } else if (medicao.archivedAt) {
        return;
      }

      pendentes.push({
        osId: medicao.id,
        itemId: item.id,
        os: medicao.number,
        cliente: medicao.cliente,
        vao: getVaoNumber(item, index),
        tipo: tipo.descricao,
        largura: item.largura,
        altura: item.altura,
        temFolhaAlta: tipoTemFolhaAlta(tipo),
        valorFolha: tipo.valorPeca ?? null,
        valorFolhaAlta: tipo.valorFolhaAlta ?? null,
        conclusao,
      });
    });
  }

  // Concluídos primeiro: são os que já estão faltando na conta de alguém.
  return pendentes.sort(
    (a, b) =>
      Number(Boolean(b.conclusao)) - Number(Boolean(a.conclusao)) ||
      a.os.localeCompare(b.os) ||
      a.vao - b.vao,
  );
}

export async function gravarFolhasVao(
  input: {
    osId: string;
    itemId: string;
    folhas: number;
    alturaFolha?: AlturaFolha;
    actorId: string;
  },
  db: ReturnType<typeof getDb> = getDb(),
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { tipoEnvidracamento: tipos } = await listMeasurementLookups();

  return db.transaction(async (tx) => {
    const [medicao] = await tx
      .select({ items: measurements.items })
      .from(measurements)
      .where(eq(measurements.id, input.osId))
      .for("update")
      .limit(1);
    if (!medicao) return { ok: false as const, message: "OS não encontrada." };

    const items = (medicao.items ?? []) as MeasurementLineItem[];
    const item = items.find((atual) => atual.id === input.itemId);
    if (!item) return { ok: false as const, message: "Vão não encontrado." };

    const progress = item.installationProgress;
    const dia = diaPagamentoVao(progress);
    if (progress?.installerId && dia) {
      const [registro] = await tx
        .select({ status: comissaoDias.status })
        .from(comissaoDias)
        .where(and(eq(comissaoDias.userId, progress.installerId), eq(comissaoDias.data, dia)))
        .limit(1);
      if (registro) {
        return {
          ok: false as const,
          message:
            registro.status === "pago"
              ? "O dia deste vão já foi pago."
              : "O dia deste vão já foi aprovado. Reabra o dia antes de informar as folhas.",
        };
      }
    }

    const resultado = informarFolhas(item, input, tipos);
    if (!resultado.ok) return resultado;

    await tx
      .update(measurements)
      .set({
        items: items.map((atual) => (atual.id === input.itemId ? resultado.item : atual)),
        // Vão concluído: não mexe na data da OS, para ela não voltar ao topo das
        // listas nem mudar os tempos dos relatórios.
        ...(progress?.concluido ? {} : { updatedAt: new Date() }),
      })
      .where(eq(measurements.id, input.osId));

    await recordAuditEvent(tx, {
      actorId: input.actorId,
      action: AUDIT_ACTIONS.COMISSAO_FOLHAS_INFORMADAS,
      measurementId: input.osId,
      itemId: input.itemId,
      payload: {
        folhas: resultado.item.folhas,
        alturaFolha: resultado.item.alturaFolha ?? null,
        valorFolha: resultado.item.comissaoPeca?.valor ?? null,
      },
    });

    return { ok: true as const };
  });
}
