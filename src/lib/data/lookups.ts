import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { cores, tipoEnvidracamento, tipoVidro, ambientes, servicos } from "@/db/schema";
import type { LookupOption, MeasurementLookups } from "./lookup-types";

export type { LookupOption, MeasurementLookups } from "./lookup-types";
export { resolveLookupLabel } from "./lookup-types";

export async function listMeasurementLookups(): Promise<MeasurementLookups> {
  const db = getDb();
  const [coresRows, vidroRows, envRows, ambienteRows, servicoRows] =
    await Promise.all([
    db
      .select({ id: cores.idCor, descricao: cores.descricao })
      .from(cores)
      .orderBy(asc(cores.descricao)),
    db
      .select({ id: tipoVidro.idTipoVidro, descricao: tipoVidro.descricao })
      .from(tipoVidro)
      .orderBy(asc(tipoVidro.descricao)),
    db
      .select({
        id: tipoEnvidracamento.idTipoEnvidracamento,
        descricao: tipoEnvidracamento.descricao,
        imagemUrl: tipoEnvidracamento.imagemUrl,
        dificuldade: tipoEnvidracamento.dificuldade,
        valorPeca: tipoEnvidracamento.valorPeca,
        cobranca: tipoEnvidracamento.cobranca,
        valorFolhaAlta: tipoEnvidracamento.valorFolhaAlta,
        tempo: tipoEnvidracamento.tempo,
        meta: tipoEnvidracamento.meta,
        metaQuantidade: tipoEnvidracamento.metaQuantidade,
        metaPor: tipoEnvidracamento.metaPor,
        bonus: tipoEnvidracamento.bonus,
      })
      .from(tipoEnvidracamento)
      .orderBy(asc(tipoEnvidracamento.descricao)),
    db
      .select({ id: ambientes.idAmbiente, descricao: ambientes.descricao })
      .from(ambientes)
      .orderBy(asc(ambientes.descricao)),
    db
      .select({
        id: servicos.id,
        descricao: servicos.descricao,
        valor: servicos.valor,
        tempo: servicos.tempo,
        meta: servicos.meta,
        metaQuantidade: servicos.metaQuantidade,
        metaPor: servicos.metaPor,
        bonus: servicos.bonus,
      })
      .from(servicos)
      .where(eq(servicos.escopo, "vao"))
      .orderBy(asc(servicos.descricao)),
  ]);

  return {
    cores: coresRows.map((r) => ({ id: r.id, descricao: r.descricao })),
    tipoVidro: vidroRows.map((r) => ({ id: r.id, descricao: r.descricao })),
    tipoEnvidracamento: envRows.map((r) => ({
      id: r.id,
      descricao: r.descricao,
      imagemUrl: r.imagemUrl,
      dificuldade: r.dificuldade,
      valorPeca: r.valorPeca,
      cobranca: r.cobranca,
      valorFolhaAlta: r.valorFolhaAlta,
      tempo: r.tempo,
      meta: r.meta,
      metaQuantidade: r.metaQuantidade,
      metaPor: r.metaPor,
      bonus: r.bonus,
    })),
    ambientes: ambienteRows.map((r) => ({ id: r.id, descricao: r.descricao })),
    servicosVao: servicoRows.map((r) => ({
      id: r.id,
      descricao: r.descricao,
      valor: r.valor,
      tempo: r.tempo,
      meta: r.meta,
      metaQuantidade: r.metaQuantidade,
      metaPor: r.metaPor,
      bonus: r.bonus,
    })),
  };
}
