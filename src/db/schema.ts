import {
  pgTable,
  text,
  uuid,
  timestamp,
  jsonb,
  pgEnum,
  varchar,
  boolean,
  integer,
  numeric,
  date,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { isNull, relations } from "drizzle-orm";
import type {
  Dimensions,
  MeasurementLineItem,
  InstallationPhotos,
  InstallationDailyNote,
} from "@/lib/workflow/schemas";

// ─── Enums ───────────────────────────────────────────────────────────────────

export const userRoles = pgEnum("user_roles", [
  "admin",
  "gerente",
  "medidor",
  "cortador",
  "motorista",
  "instalador",
]);

export type UserRole = (typeof userRoles.enumValues)[number];

/** Pipeline principal da OS (máquina de estados) */
export const osStatus = pgEnum("os_status", [
  // MEDIÇÃO
  "medicao_orcamento",
  "medicao_final",
  // PLANO DE CORTE
  "cortes",
  "embalagem",
  "acessorios_plano",
  // TRANSPORTE
  "transporte_perfil",
  "transporte_estrutural",
  "transporte_perfis_total",
  "transporte_acessorios",
  "transporte_levar_vidro",
  // INSTALAÇÃO
  "instalacao_estrutural",
  "instalacao_vidros",
  "concluido",
]);

export const measurementTypes = pgEnum("measurement_types", [
  "orcamento",
  "final",
]);

export const measurementStatus = pgEnum("measurement_status", [
  "pendente",
  "medida",
]);

export const measurementPriority = pgEnum("measurement_priority", [
  "normal",
  "alta",
  "urgente",
]);

/** Tipos de evento de trabalho pontuados */
export const workEventType = pgEnum("work_event_type", [
  "corte_vao",
  "transporte_vao",
  "instalacao_vao",
  "medicao",
]);

export type WorkEventType = (typeof workEventType.enumValues)[number];

// ─── Lookup tables ─────────────────────────────────────────────────────────────

export const cores = pgTable("cores", {
  idCor: uuid("id_cor").defaultRandom().primaryKey(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
});

export const tipoVidro = pgTable("tipo_vidro", {
  idTipoVidro: uuid("id_tipo_vidro").defaultRandom().primaryKey(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
});

/** Como a peça é paga: por vão (quantidade) ou por folha (sacada, Porta Max). */
export const cobrancaPeca = pgEnum("cobranca_peca", ["peca", "folha"]);

export type CobrancaPeca = (typeof cobrancaPeca.enumValues)[number];

/** Janela da meta: o dia inteiro ou cada período (manhã e tarde). */
export const metaPor = pgEnum("meta_por", ["dia", "periodo"]);

export type MetaPor = (typeof metaPor.enumValues)[number];

export const tipoEnvidracamento = pgTable("tipo_envidracamento", {
  idTipoEnvidracamento: uuid("id_tipo_envidracamento")
    .defaultRandom()
    .primaryKey(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
  imagemUrl: varchar("imagem_url", { length: 2048 }),
  /** Multiplicador de pontuação por vão (ex.: box=1, sacada=3). */
  dificuldade: integer("dificuldade").notNull().default(1),
  /** Valor da peça (ou da folha) para comissão do instalador, em reais. */
  valorPeca: numeric("valor_peca", { precision: 12, scale: 2 }),
  /** Peça paga por vão ou por folha. */
  cobranca: cobrancaPeca("cobranca").notNull().default("peca"),
  /** Valor da folha alta (2600). Vazio quando o tipo não tem altura de folha. */
  valorFolhaAlta: numeric("valor_folha_alta", { precision: 12, scale: 2 }),
  /** Duração prevista, texto livre (ex.: "2 h", "1,5 h"). */
  tempo: varchar("tempo", { length: 64 }),
  /** Texto da meta, mantido em sincronia com meta_quantidade/meta_por para exibição. */
  meta: varchar("meta", { length: 64 }),
  /** Quantidade que fecha a meta. Vazio quando não há meta. */
  metaQuantidade: integer("meta_quantidade"),
  metaPor: metaPor("meta_por"),
  /** Bônus em reais quando a meta fecha. */
  bonus: numeric("bonus", { precision: 12, scale: 2 }),
});

export const ambientes = pgTable("ambientes", {
  idAmbiente: uuid("id_ambiente").defaultRandom().primaryKey(),
  descricao: varchar("descricao", { length: 255 }).notNull(),
});

/** Onde o serviço entra na operação: no vão da medição ou avulso no dia. */
export const servicoEscopo = pgEnum("servico_escopo", ["vao", "avulso"]);

export type ServicoEscopo = (typeof servicoEscopo.enumValues)[number];

/**
 * Como o valor do serviço é calculado:
 * - unidade: valor × quantidade;
 * - base_mais_unidade: valor + adicional × quantidade (corrida + vidro);
 * - base_mais_hora: valor cobre as horas incluídas, cada hora a mais soma o adicional.
 */
export const servicoCalculo = pgEnum("servico_calculo", [
  "unidade",
  "base_mais_unidade",
  "base_mais_hora",
]);

export type ServicoCalculo = (typeof servicoCalculo.enumValues)[number];

/** Catálogo de comissão dos serviços que não são o tipo de envidraçamento. */
export const servicos = pgTable(
  "servicos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    descricao: varchar("descricao", { length: 255 }).notNull(),
    /** Valor da peça ou do atendimento, em reais. */
    valor: numeric("valor", { precision: 12, scale: 2 }).notNull(),
    /** Duração prevista, texto livre (ex.: "2 h", "1,5 h"). */
    tempo: varchar("tempo", { length: 64 }),
    /** Texto da meta, mantido em sincronia com meta_quantidade/meta_por para exibição. */
    meta: varchar("meta", { length: 64 }),
    metaQuantidade: integer("meta_quantidade"),
    metaPor: metaPor("meta_por"),
    /** Bônus em reais quando a meta fecha. Vazio quando o serviço não tem bônus. */
    bonus: numeric("bonus", { precision: 12, scale: 2 }),
    escopo: servicoEscopo("escopo").notNull(),
    calculo: servicoCalculo("calculo").notNull().default("unidade"),
    /** Por unidade (base_mais_unidade) ou por hora a mais (base_mais_hora). */
    adicional: numeric("adicional", { precision: 12, scale: 2 }),
    /** Horas cobertas pelo valor base (base_mais_hora). */
    horasIncluidas: integer("horas_incluidas"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_servicos_descricao").on(t.descricao),
    index("idx_servicos_escopo").on(t.escopo),
  ],
);

// ─── Core ──────────────────────────────────────────────────────────────────────

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    phone: varchar("phone", { length: 20 }),
    roles: userRoles("roles").array().notNull(),
    passwordHash: varchar("password_hash", { length: 255 }),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_users_roles_gin").using("gin", t.roles),
    index("idx_users_active").on(t.active),
  ],
);

/** Carro do instalador num dia. A comissão só entra se a meta desse dia fechar. */
export const diasInstalador = pgTable(
  "dias_instalador",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    data: date("data", { mode: "string" }).notNull(),
    deslocamentoCarro: boolean("deslocamento_carro").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.data] })],
);

/** Corrida, visita e assistência lançadas no dia, fora do vão. */
export const lancamentosAvulsos = pgTable(
  "lancamentos_avulsos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    data: date("data", { mode: "string" }).notNull(),
    servicoId: uuid("servico_id").references(() => servicos.id, {
      onDelete: "set null",
    }),
    quantidade: integer("quantidade").notNull().default(1),
    horas: numeric("horas", { precision: 6, scale: 2 }),
    descricao: varchar("descricao", { length: 255 }).notNull(),
    valor: numeric("valor", { precision: 12, scale: 2 }).notNull(),
    tempo: varchar("tempo", { length: 64 }),
    meta: varchar("meta", { length: 64 }),
    bonus: numeric("bonus", { precision: 12, scale: 2 }),
    calculo: servicoCalculo("calculo").notNull().default("unidade"),
    adicional: numeric("adicional", { precision: 12, scale: 2 }),
    horasIncluidas: integer("horas_incluidas"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("idx_lancamentos_avulsos_user_data").on(t.userId, t.data)],
);

/** Aprovado: entra no saldo a pagar. Pago: já saiu num pagamento. */
export const comissaoDiaStatus = pgEnum("comissao_dia_status", ["aprovado", "pago"]);

export type ComissaoDiaStatus = (typeof comissaoDiaStatus.enumValues)[number];

/** Pagamento de comissão: junta os dias aprovados do instalador. */
export const comissaoPagamentos = pgTable(
  "comissao_pagamentos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    total: numeric("total", { precision: 12, scale: 2 }).notNull(),
    pagoEm: timestamp("pago_em", { withTimezone: true }).defaultNow().notNull(),
    pagoPor: uuid("pago_por").references(() => users.id, { onDelete: "set null" }),
    observacao: varchar("observacao", { length: 500 }),
  },
  (t) => [index("idx_comissao_pagamentos_user").on(t.userId, t.pagoEm)],
);

export type ComissaoDiaLinha = { descricao: string; valor: number };
export type ComissaoDiaAjuste = { descricao: string; valor: number };

/** Dia do instalador aprovado pelo admin. Guarda a conta do momento e trava o dia. */
export const comissaoDias = pgTable(
  "comissao_dias",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    data: date("data", { mode: "string" }).notNull(),
    linhas: jsonb("linhas").$type<ComissaoDiaLinha[]>().notNull(),
    ajustes: jsonb("ajustes").$type<ComissaoDiaAjuste[]>().notNull().default([]),
    total: numeric("total", { precision: 12, scale: 2 }).notNull(),
    status: comissaoDiaStatus("status").notNull().default("aprovado"),
    aprovadoPor: uuid("aprovado_por").references(() => users.id, {
      onDelete: "set null",
    }),
    aprovadoEm: timestamp("aprovado_em", { withTimezone: true })
      .defaultNow()
      .notNull(),
    pagamentoId: uuid("pagamento_id").references(() => comissaoPagamentos.id, {
      onDelete: "restrict",
    }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.data] }),
    index("idx_comissao_dias_status").on(t.userId, t.status),
  ],
);

export const measurements = pgTable(
  "measurements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    number: varchar("number", { length: 32 }).notNull().unique(),
    type: measurementTypes("type").notNull(),
    status: measurementStatus("status").default("pendente").notNull(),
    etapa: osStatus("etapa").default("medicao_final").notNull(),
    priority: measurementPriority("priority").default("normal").notNull(),
    assignedUserId: uuid("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cliente: varchar("cliente", { length: 255 }),
    telefone: varchar("telefone", { length: 20 }),
    endereco: text("endereco"),
    numeroOrcamento: varchar("numero_orcamento", { length: 64 }),
    budgetReference: varchar("budget_reference", { length: 64 }),
    sourcePdfUrl: text("source_pdf_url"),
    description: text("description"),
    scheduledDate: timestamp("scheduled_date", { withTimezone: true }),
    dimensions: jsonb("dimensions").$type<Dimensions>(),
    items: jsonb("items").$type<MeasurementLineItem[]>(),
    photos: jsonb("photos").$type<string[]>(),
    notes: text("notes"),
    /** Timestamp do dispositivo cliente ao salvar — usado para resolução de conflitos offline */
    clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
    /** Identificador do dispositivo de origem do sync offline */
    deviceId: varchar("device_id", { length: 128 }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** Horário em que o instalador confirmou o último vão e a OS fechou. */
    concludedAt: timestamp("concluded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_meas_type").on(t.type),
    index("idx_meas_status").on(t.status),
    index("idx_meas_etapa").on(t.etapa),
    index("idx_meas_priority").on(t.priority),
    index("idx_meas_assigned").on(t.assignedUserId),
    index("idx_meas_updated_at").on(t.updatedAt),
    index("idx_meas_etapa_updated").on(t.etapa, t.updatedAt),
    index("idx_meas_etapa_assigned_updated").on(t.etapa, t.assignedUserId, t.updatedAt),
    index("idx_meas_archived_at").on(t.archivedAt),
  ],
);

/** Auditoria de transições de etapa */
export const statusHistory = pgTable(
  "status_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    measurementId: uuid("measurement_id")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    fromStatus: osStatus("from_status").notNull(),
    toStatus: osStatus("to_status").notNull(),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    changedById: uuid("changed_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_status_history_measurement").on(t.measurementId),
    index("idx_status_history_created").on(t.createdAt),
    index("idx_status_history_measurement_created").on(
      t.measurementId,
      t.createdAt,
    ),
    index("idx_status_history_changed_by").on(t.changedById),
  ],
);

// ─── Produção (corte) ──────────────────────────────────────────────────────────

export const cuttingPlans = pgTable(
  "cutting_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idMedicao: uuid("id_medicao")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    corteFeito: boolean("corte_feito").default(false).notNull(),
    embalagemFeita: boolean("embalagem_feita").default(false).notNull(),
    acessoriosFeitos: boolean("acessorios_feitos").default(false).notNull(),
    vidrosFeitos: boolean("vidros_feitos").default(false).notNull(),
    cutterNotes: text("cutter_notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_cut_medicao_unique").on(t.idMedicao),
  ],
);

// ─── Veículos ──────────────────────────────────────────────────────────────────

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    description: varchar("description", { length: 255 }).notNull(),
    plate: varchar("plate", { length: 20 }).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_vehicles_plate").on(t.plate),
    index("idx_vehicles_active").on(t.active),
  ],
);

// ─── Logística ─────────────────────────────────────────────────────────────────

export const transportLogs = pgTable(
  "transport_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idMedicao: uuid("id_medicao")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    driverId: uuid("driver_id").references(() => users.id, {
      onDelete: "set null",
    }),
    vehicleId: uuid("vehicle_id").references(() => vehicles.id, {
      onDelete: "set null",
    }),
    vehiclePlate: varchar("vehicle_plate", { length: 20 }),
    routeNotes: text("route_notes"),
    // Sub-etapas independentes — desbloqueadas pelos cutting steps correspondentes
    levarPerfilEstrutural: boolean("levar_perfil_estrutural").default(false).notNull(),
    levarPerfilTotal: boolean("levar_perfis_total").default(false).notNull(),
    levarAcessorios: boolean("levar_acessorios").default(false).notNull(),
    levarVidros: boolean("levar_vidros").default(false).notNull(),
    transporteConcluido: boolean("transporte_concluido").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_trans_medicao_unique").on(t.idMedicao),
    index("idx_trans_driver").on(t.driverId),
    index("idx_trans_vehicle").on(t.vehicleId),
  ],
);

// ─── Instalação ────────────────────────────────────────────────────────────────

export const installationLogs = pgTable(
  "installation_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idMedicao: uuid("id_medicao")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    // Sub-etapas independentes — desbloqueadas pelos transport steps correspondentes
    instalacaoEstruturalFeita: boolean("instalacao_estrutural_feita").default(false).notNull(),
    instalacaoVidrosFeita: boolean("instalacao_vidros_feita").default(false).notNull(),
    instalacaoAcabamentoFeito: boolean("instalacao_acabamento_feito").default(false).notNull(),
    photos: jsonb("photos").$type<InstallationPhotos>(),
    dailyNotes: jsonb("daily_notes").$type<InstallationDailyNote[]>(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_inst_medicao_unique").on(t.idMedicao),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    type: varchar("type", { length: 64 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body").notNull(),
    href: text("href"),
    measurementId: uuid("measurement_id").references(() => measurements.id, {
      onDelete: "set null",
    }),
    cuttingPlanId: uuid("cutting_plan_id").references(() => cuttingPlans.id, {
      onDelete: "set null",
    }),
    transportLogId: uuid("transport_log_id").references(
      () => transportLogs.id,
      { onDelete: "set null" },
    ),
    installationLogId: uuid("installation_log_id").references(
      () => installationLogs.id,
      { onDelete: "set null" },
    ),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_notifications_user_created").on(t.userId, t.createdAt),
    index("idx_notifications_user_read").on(t.userId, t.readAt),
    index("idx_notifications_user_unread").on(t.userId).where(isNull(t.readAt)),
  ],
);

// ─── Pontuação por desempenho ──────────────────────────────────────────────────

/** Configuração de pontos por tipo de evento — editável pelo admin */
export const scoringRules = pgTable("scoring_rules", {
  eventType: workEventType("event_type").primaryKey(),
  points: integer("points").notNull().default(10),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Ledger append-only de eventos de trabalho pontuados por funcionário */
export const workEvents = pgTable(
  "work_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    measurementId: uuid("measurement_id")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    /** ID do vão, ou '__os__' para eventos de OS inteira (ex.: medição) */
    itemId: text("item_id").notNull(),
    eventType: workEventType("event_type").notNull(),
    /** Snapshot dos pontos no momento do registro — imune a mudanças futuras na config */
    points: integer("points").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("idx_work_events_unique").on(t.measurementId, t.itemId, t.eventType),
    index("idx_work_events_user_id").on(t.userId),
    index("idx_work_events_created_at").on(t.createdAt),
    index("idx_work_events_user_created").on(t.userId, t.createdAt),
  ],
);

/** Trilha append-only de auditoria operacional e admin */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    measurementId: uuid("measurement_id").references(() => measurements.id, {
      onDelete: "set null",
    }),
    itemId: text("item_id"),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_audit_events_measurement_created").on(t.measurementId, t.createdAt),
    index("idx_audit_events_actor_created").on(t.actorId, t.createdAt),
    index("idx_audit_events_action_created").on(t.action, t.createdAt),
    index("idx_audit_events_entity").on(t.entityType, t.entityId),
  ],
);

export type AuditEvent = typeof auditEvents.$inferSelect;

// ─── Pedidos (compra de material de orçamento) ────────────────────────────────

export const pedidos = pgTable(
  "pedidos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idMedicao: uuid("id_medicao")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    pedidoFeito: boolean("pedido_feito").default(false).notNull(),
    pedidoFeitoAt: timestamp("pedido_feito_at", { withTimezone: true }),
    pedidoFeitoPorId: uuid("pedido_feito_por_id").references(() => users.id, {
      onDelete: "set null",
    }),
    pedidoRecebido: boolean("pedido_recebido").default(false).notNull(),
    pedidoRecebidoAt: timestamp("pedido_recebido_at", { withTimezone: true }),
    pedidoRecebidoPorId: uuid("pedido_recebido_por_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("idx_pedidos_medicao_unique").on(t.idMedicao),
    index("idx_pedidos_feito_por").on(t.pedidoFeitoPorId),
    index("idx_pedidos_recebido_por").on(t.pedidoRecebidoPorId),
  ],
);

export type Pedido = typeof pedidos.$inferSelect;

// ─── Fila de impressão de etiquetas ────────────────────────────────────────────

export const labelPrintJobStatus = pgEnum("label_print_job_status", [
  "pending",
  "printing",
  "done",
  "failed",
]);

export type LabelPrintJobStatus = (typeof labelPrintJobStatus.enumValues)[number];

/** Jobs de etiqueta: o browser enfileira; o agente Windows no PC imprime via USB */
export const labelPrintJobs = pgTable(
  "label_print_jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    measurementId: uuid("measurement_id")
      .references(() => measurements.id, { onDelete: "cascade" })
      .notNull(),
    itemId: text("item_id").notNull(),
    raw: text("raw").notNull(),
    status: labelPrintJobStatus("status").notNull().default("pending"),
    error: text("error"),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("idx_label_print_jobs_status_created").on(t.status, t.createdAt),
    index("idx_label_print_jobs_measurement").on(t.measurementId),
  ],
);

export type LabelPrintJob = typeof labelPrintJobs.$inferSelect;

// ─── Role screen access ────────────────────────────────────────────────────────

/** Matriz configurável de acesso tela x papel. admin não é armazenado (acesso total implícito). */
export const roleScreenAccess = pgTable(
  "role_screen_access",
  {
    role: userRoles("role").notNull(),
    screen: text("screen").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.role, t.screen] })],
);

export type RoleScreenAccess = typeof roleScreenAccess.$inferSelect;

// ─── Relations ─────────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ many }) => ({
  assignedMeasurements: many(measurements, { relationName: "assignedMeasurements" }),
  cuttingPlans: many(cuttingPlans),
  transportLogs: many(transportLogs),
  installationLogs: many(installationLogs),
  statusChanges: many(statusHistory),
  notifications: many(notifications),
}));

export const coresRelations = relations(cores, () => ({}));

export const tipoVidroRelations = relations(tipoVidro, () => ({}));

export const tipoEnvidracamentoRelations = relations(
  tipoEnvidracamento,
  () => ({}),
);

export const ambientesRelations = relations(ambientes, () => ({}));

export const measurementsRelations = relations(measurements, ({ one, many }) => ({
  assignedUser: one(users, {
    fields: [measurements.assignedUserId],
    references: [users.id],
    relationName: "assignedMeasurements",
  }),
  cuttingPlan: one(cuttingPlans),
  transportLog: one(transportLogs),
  installationLog: one(installationLogs),
  pedido: one(pedidos),
  statusHistory: many(statusHistory),
}));

export const pedidosRelations = relations(pedidos, ({ one }) => ({
  measurement: one(measurements, {
    fields: [pedidos.idMedicao],
    references: [measurements.id],
  }),
  pedidoFeitoPor: one(users, {
    fields: [pedidos.pedidoFeitoPorId],
    references: [users.id],
    relationName: "pedidoFeitoPor",
  }),
  pedidoRecebidoPor: one(users, {
    fields: [pedidos.pedidoRecebidoPorId],
    references: [users.id],
    relationName: "pedidoRecebidoPor",
  }),
}));

export const statusHistoryRelations = relations(statusHistory, ({ one }) => ({
  measurement: one(measurements, {
    fields: [statusHistory.measurementId],
    references: [measurements.id],
  }),
  changedBy: one(users, {
    fields: [statusHistory.changedById],
    references: [users.id],
  }),
}));

export const cuttingPlansRelations = relations(cuttingPlans, ({ one }) => ({
  measurement: one(measurements, {
    fields: [cuttingPlans.idMedicao],
    references: [measurements.id],
  }),
}));

export const vehiclesRelations = relations(vehicles, ({ many }) => ({
  transportLogs: many(transportLogs),
}));

export const transportLogsRelations = relations(transportLogs, ({ one }) => ({
  measurement: one(measurements, {
    fields: [transportLogs.idMedicao],
    references: [measurements.id],
  }),
  driver: one(users, {
    fields: [transportLogs.driverId],
    references: [users.id],
  }),
  vehicle: one(vehicles, {
    fields: [transportLogs.vehicleId],
    references: [vehicles.id],
  }),
}));

export const installationLogsRelations = relations(installationLogs, ({ one }) => ({
  measurement: one(measurements, {
    fields: [installationLogs.idMedicao],
    references: [measurements.id],
  }),
}));

export const workEventsRelations = relations(workEvents, ({ one }) => ({
  user: one(users, {
    fields: [workEvents.userId],
    references: [users.id],
  }),
  measurement: one(measurements, {
    fields: [workEvents.measurementId],
    references: [measurements.id],
  }),
}));

// ─── Type exports ──────────────────────────────────────────────────────────────

export type User = typeof users.$inferSelect;
export type Vehicle = typeof vehicles.$inferSelect;
export type Measurement = typeof measurements.$inferSelect;
export type OsStatus = (typeof osStatus.enumValues)[number];
export type MeasurementDbStatus = (typeof measurementStatus.enumValues)[number];
export type MeasurementPriority = (typeof measurementPriority.enumValues)[number];
export type MeasurementDbType = (typeof measurementTypes.enumValues)[number];
export type ScoringRule = typeof scoringRules.$inferSelect;
export type WorkEvent = typeof workEvents.$inferSelect;

/** @deprecated Use Measurement — alias mantido durante migração do código */
export type ServiceOrder = Measurement;
