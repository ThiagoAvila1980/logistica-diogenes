import { z } from "zod";

export const dimensionsSchema = z.record(z.string(), z.number());

export const photosSchema = z.array(z.string().url().or(z.string().min(1)));

/** Fotos persistidas no log de instalação */
export const installationPhotosStorageSchema = z.object({
  service: z.array(z.string()).optional(),
});

/** Observação diária do instalador (uma por dia de serviço) */
export const installationDailyNoteSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  text: z.string().min(1).max(2000),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const installationDailyNotesSchema = z.array(installationDailyNoteSchema);

export type InstallationDailyNote = z.infer<typeof installationDailyNoteSchema>;

const positiveDimension = z.coerce.number().positive();
const extraDimensions = z.array(positiveDimension).optional();

/** Desenho individual de uma medição */
export const drawingItemSchema = z.object({
  id: z.string().min(1),
  url: z.string(),
});

export type DrawingItem = z.infer<typeof drawingItemSchema>;

/** Progresso de corte por vão (item de medição) */
export const itemCuttingProgressSchema = z.object({
  corte: z.boolean().default(false),
  embalagem: z.boolean().default(false),
  acessorios: z.boolean().default(false),
  vidros: z.boolean().default(false),
});

export type ItemCuttingProgress = z.infer<typeof itemCuttingProgressSchema>;

/** Foto de evidência por etapa de corte (uma URL por passo). */
export const itemCuttingStepPhotosSchema = z.object({
  corte: z.string().min(1).optional(),
  embalagem: z.string().min(1).optional(),
  acessorios: z.string().min(1).optional(),
  vidros: z.string().min(1).optional(),
});

export type ItemCuttingStepPhotos = z.infer<typeof itemCuttingStepPhotosSchema>;
export type CuttingChecklistStep = keyof ItemCuttingProgress;

/** Progresso de instalação por vão (item de medição) */
export const itemInstallationProgressSchema = z.object({
  estrutural: z.boolean().default(false),
  vidros: z.boolean().default(false),
  acabamento: z.boolean().default(false),
  /** Confirmado explicitamente pelo instalador após todas as fases do vão */
  concluido: z.boolean().default(false).optional(),
  installerId: z.string().uuid().nullable().optional(),
  /**
   * Data de agendamento (BD: `data_agendamento`, tipo date — ISO `yyyy-MM-dd`).
   * Preenchida ao designar o instalador no vão, na tela de instalação.
   */
  scheduledInstallationDate: z.string().nullable().optional(),
  /**
   * Data/hora em que o vão teve sua primeira fase concluída
   * (BD: `data_finalizacao_vao`, tipo datetime — ISO 8601). Preenchida
   * automaticamente (oculta) quando o instalador conclui a 1ª fase enviando
   * fotos; não muda depois.
   */
  completedAt: z.string().datetime().nullable().optional(),
  /** Quando o instalador confirmou o vão. Define o dia da comissão. */
  concluidoEm: z.string().datetime().nullish(),
});

export type ItemInstallationProgress = z.infer<typeof itemInstallationProgressSchema>;
export type InstallationChecklistStep = "estrutural" | "vidros" | "acabamento";

/** Fotos de evidência por etapa de instalação (uma ou mais URLs por passo). */
export const itemInstallationStepPhotosSchema = z.object({
  estrutural: z.array(z.string().min(1)).min(1).optional(),
  vidros: z.array(z.string().min(1)).min(1).optional(),
  acabamento: z.array(z.string().min(1)).min(1).optional(),
});

export type ItemInstallationStepPhotos = z.infer<
  typeof itemInstallationStepPhotosSchema
>;

/** Janela da meta: o dia inteiro ou cada período (manhã e tarde). */
export const metaPorSchema = z.enum(["dia", "periodo"]);

/** Altura de referência da folha (sacada): 1700 paga o valor base, 2600 o valor alto. */
export const alturaFolhaSchema = z.enum(["1700", "2600"]);

export type AlturaFolha = z.infer<typeof alturaFolhaSchema>;

/** Serviço do catálogo lançado no vão, com o preço da hora da medição. */
export const vaoServicoSchema = z.object({
  servicoId: z.string().uuid(),
  quantidade: z.coerce.number().int().min(1).max(999),
  descricao: z.string().min(1).max(255),
  valor: z.string().regex(/^\d+(\.\d{1,2})?$/),
  tempo: z.string().max(64).nullish(),
  meta: z.string().max(64).nullish(),
  bonus: z.string().regex(/^\d+(\.\d{1,2})?$/).nullish(),
  metaQuantidade: z.number().int().positive().nullish(),
  metaPor: metaPorSchema.nullish(),
  /** true quando o instalador confirmou. Só o confirmado entra na comissão. */
  executado: z.boolean().optional(),
});

export type VaoServico = z.infer<typeof vaoServicoSchema>;

/** Motorista, data e veículo designados para um item de ticagem específico do vão */
export const transportStepAssignmentSchema = z.object({
  driverId: z.string().uuid().nullable().optional(),
  scheduledDate: z.string().nullable().optional(),
  vehicleId: z.string().uuid().nullable().optional(),
});

export type TransportStepAssignment = z.infer<typeof transportStepAssignmentSchema>;

/** Progresso de transporte por vão (item de medição) */
export const itemTransportProgressSchema = z.object({
  perfilEstrutural: z.boolean().default(false),
  perfilTotal: z.boolean().default(false),
  acessorios: z.boolean().default(false),
  vidros: z.boolean().default(false),
  observacoes: z.string().max(2000).optional(),
  /**
   * @deprecated Legado (veículo único por vão). Mantido como valor
   * inicial (fallback) para itens de ticagem que ainda não têm um veículo
   * definido individualmente em `stepAssignments`.
   */
  vehicleId: z.string().uuid().nullable().optional(),
  /**
   * @deprecated Legado (motorista único por vão). Mantido como valor
   * inicial (fallback) para itens de ticagem que ainda não têm um motorista
   * definido individualmente em `stepAssignments`.
   */
  driverId: z.string().uuid().nullable().optional(),
  /** @deprecated Legado (data única por vão). Ver `driverId`. */
  scheduledTransportDate: z.string().nullable().optional(),
  /** Motorista, data e veículo por item de ticagem (perfil estrutural, perfil total, acessórios, vidros) */
  stepAssignments: z
    .object({
      perfilEstrutural: transportStepAssignmentSchema.optional(),
      perfilTotal: transportStepAssignmentSchema.optional(),
      acessorios: transportStepAssignmentSchema.optional(),
      vidros: transportStepAssignmentSchema.optional(),
    })
    .partial()
    .optional(),
});

export type ItemTransportProgress = z.infer<typeof itemTransportProgressSchema>;

/** Preço da peça copiado do tipo na medição. A sacada guarda valor por folha. */
export const comissaoPecaSchema = z.object({
  descricao: z.string().min(1).max(255),
  valor: z.string().regex(/^\d+(\.\d{1,2})?$/).nullish(),
  tempo: z.string().max(64).nullish(),
  meta: z.string().max(64).nullish(),
  bonus: z.string().regex(/^\d+(\.\d{1,2})?$/).nullish(),
  metaQuantidade: z.number().int().positive().nullish(),
  metaPor: metaPorSchema.nullish(),
  /** true quando o valor é por folha (sacada, Porta Max): a quantidade vem de item.folhas. */
  porFolha: z.boolean().optional(),
});

export type ComissaoPeca = z.infer<typeof comissaoPecaSchema>;

/** Item de medição em campo (desenho + ambiente + dimensões por peça) */
export const measurementLineItemSchema = z.object({
  id: z.string().min(1),
  /**
   * Número estável do vão, definido uma única vez na criação e nunca
   * recalculado. Existe para que "Vão N" seja o mesmo em todas as telas
   * (transporte, instalação, concluídos), mesmo quando uma tela recebe só
   * um subconjunto filtrado dos vãos (ex.: motorista vendo só seu vão).
   * Opcional para compatibilidade com dados salvos antes desta migração —
   * nesse caso a posição no array original é usada como fallback.
   */
  vaoNumber: z.number().int().positive().optional(),
  idAmbiente: z.string().uuid().nullish(),
  qty: z.coerce.number().int().positive(),
  largura: positiveDimension,
  altura: positiveDimension,
  /** Larguras adicionais (ex.: vão superior e inferior em arco) */
  largurasExtras: extraDimensions,
  /** Alturas adicionais (ex.: lateral e central em arco) */
  alturasExtras: extraDimensions,
  /** UI: seção de medidas irregulares expandida no formulário */
  mostrarMedidasExtras: z.boolean().optional(),
  idCor: z.string().uuid().nullish(),
  idTipoVidro: z.string().uuid().nullish(),
  idTipoEnvidracamento: z.string().uuid().nullish(),
  /** @deprecated Use drawings[] — mantido para compatibilidade com dados antigos */
  drawingUrl: z.string().nullable().optional(),
  /** Desenhos da medição (substitui drawingUrl) */
  drawings: z.array(drawingItemSchema).optional(),
  observacao: z.string().max(500).optional(),
  photos: photosSchema.optional(),
  /** Marcado true quando o vão foi selecionado para envio ao plano de corte */
  sentToCutting: z.boolean().optional(),
  /** Progresso de corte por vão — preenchido na tela de produção */
  cuttingProgress: itemCuttingProgressSchema.optional(),
  /** Foto de evidência por etapa de corte */
  cuttingStepPhotos: itemCuttingStepPhotosSchema.optional(),
  /** Progresso de transporte por vão — preenchido na tela de logística */
  transportProgress: itemTransportProgressSchema.optional(),
  /** Progresso de instalação por vão — preenchido na tela de instalação */
  installationProgress: itemInstallationProgressSchema.optional(),
  /** Fotos de evidência por etapa de instalação */
  installationStepPhotos: itemInstallationStepPhotosSchema.optional(),
  /** Serviços marcados como "no vão" no catálogo. */
  servicos: z.array(vaoServicoSchema).max(20).optional(),
  /** Preço da peça na hora da medição. Edição posterior do catálogo não reescreve. */
  comissaoPeca: comissaoPecaSchema.optional(),
  /** Número de folhas, nos tipos cobrados por folha. */
  folhas: z.coerce.number().int().min(1).max(200).optional(),
  /** Altura de referência da folha, nos tipos com valor de folha alta. */
  alturaFolha: alturaFolhaSchema.optional(),
});

export const measurementItemsSchema = z
  .array(measurementLineItemSchema)
  .min(1, "Adicione ao menos uma medição com dimensões");

export type Dimensions = z.infer<typeof dimensionsSchema>;
export type MeasurementLineItem = z.infer<typeof measurementLineItemSchema>;
export type InstallationPhotos = z.infer<typeof installationPhotosStorageSchema>;
