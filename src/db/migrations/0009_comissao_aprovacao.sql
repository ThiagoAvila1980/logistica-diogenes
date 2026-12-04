CREATE TYPE "public"."cobranca_peca" AS ENUM('peca', 'folha');--> statement-breakpoint
CREATE TYPE "public"."comissao_dia_status" AS ENUM('aprovado', 'pago');--> statement-breakpoint
CREATE TYPE "public"."meta_por" AS ENUM('dia', 'periodo');--> statement-breakpoint
CREATE TYPE "public"."servico_calculo" AS ENUM('unidade', 'base_mais_unidade', 'base_mais_hora');--> statement-breakpoint
CREATE TABLE "comissao_dias" (
	"user_id" uuid NOT NULL,
	"data" date NOT NULL,
	"linhas" jsonb NOT NULL,
	"ajustes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"status" "comissao_dia_status" DEFAULT 'aprovado' NOT NULL,
	"aprovado_por" uuid,
	"aprovado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"pagamento_id" uuid,
	CONSTRAINT "comissao_dias_user_id_data_pk" PRIMARY KEY("user_id","data")
);
--> statement-breakpoint
CREATE TABLE "comissao_pagamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"pago_em" timestamp with time zone DEFAULT now() NOT NULL,
	"pago_por" uuid,
	"observacao" varchar(500)
);
--> statement-breakpoint
ALTER TABLE "lancamentos_avulsos" ADD COLUMN "calculo" "servico_calculo" DEFAULT 'unidade' NOT NULL;--> statement-breakpoint
ALTER TABLE "lancamentos_avulsos" ADD COLUMN "adicional" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "lancamentos_avulsos" ADD COLUMN "horas_incluidas" integer;--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "meta_quantidade" integer;--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "meta_por" "meta_por";--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "calculo" "servico_calculo" DEFAULT 'unidade' NOT NULL;--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "adicional" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "servicos" ADD COLUMN "horas_incluidas" integer;--> statement-breakpoint
ALTER TABLE "tipo_envidracamento" ADD COLUMN "cobranca" "cobranca_peca" DEFAULT 'peca' NOT NULL;--> statement-breakpoint
ALTER TABLE "tipo_envidracamento" ADD COLUMN "valor_folha_alta" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "tipo_envidracamento" ADD COLUMN "meta_quantidade" integer;--> statement-breakpoint
ALTER TABLE "tipo_envidracamento" ADD COLUMN "meta_por" "meta_por";--> statement-breakpoint
ALTER TABLE "comissao_dias" ADD CONSTRAINT "comissao_dias_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_dias" ADD CONSTRAINT "comissao_dias_aprovado_por_users_id_fk" FOREIGN KEY ("aprovado_por") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_dias" ADD CONSTRAINT "comissao_dias_pagamento_id_comissao_pagamentos_id_fk" FOREIGN KEY ("pagamento_id") REFERENCES "public"."comissao_pagamentos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_pagamentos" ADD CONSTRAINT "comissao_pagamentos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_pagamentos" ADD CONSTRAINT "comissao_pagamentos_pago_por_users_id_fk" FOREIGN KEY ("pago_por") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_comissao_dias_status" ON "comissao_dias" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "idx_comissao_pagamentos_user" ON "comissao_pagamentos" USING btree ("user_id","pago_em");--> statement-breakpoint
-- Meta em texto ("4 por dia", "2 box por período") vira quantidade + janela.
UPDATE "tipo_envidracamento"
SET "meta_quantidade" = substring("meta" from '(\d+)')::int,
    "meta_por" = CASE WHEN "meta" ~* 'per[ií]odo' THEN 'periodo'::"meta_por" ELSE 'dia'::"meta_por" END
WHERE "meta" ~ '\d' AND ("meta" ~* 'per[ií]odo' OR "meta" ~* 'por\s*dia');
--> statement-breakpoint
UPDATE "servicos"
SET "meta_quantidade" = substring("meta" from '(\d+)')::int,
    "meta_por" = CASE WHEN "meta" ~* 'per[ií]odo' THEN 'periodo'::"meta_por" ELSE 'dia'::"meta_por" END
WHERE "meta" ~ '\d' AND ("meta" ~* 'per[ií]odo' OR "meta" ~* 'por\s*dia');
--> statement-breakpoint
-- Sacada paga por folha: R$ 40 na folha 1700 e R$ 70 na 2600. O bônus em dias fica no ajuste manual.
UPDATE "tipo_envidracamento"
SET "cobranca" = 'folha', "valor_peca" = '40.00', "valor_folha_alta" = '70.00',
    "bonus" = NULL, "meta" = NULL, "meta_quantidade" = NULL, "meta_por" = NULL
-- Só os tipos que começam com "Sacada": "Manutenção sacada" não é instalação de folha.
WHERE "descricao" ILIKE 'sacada%';
--> statement-breakpoint
-- Porta Max paga por folha: R$ 80, meta de 4 folhas no dia, bônus R$ 10.
UPDATE "tipo_envidracamento"
SET "cobranca" = 'folha', "valor_peca" = '80.00', "valor_folha_alta" = NULL,
    "meta" = '4 por dia', "meta_quantidade" = 4, "meta_por" = 'dia', "bonus" = '10.00'
WHERE "descricao" = 'Porta sistema deslizante';
--> statement-breakpoint
-- Corrida + vidro: R$ 25 + R$ 5 por peça. O "+5" saía do campo bônus.
UPDATE "servicos"
SET "calculo" = 'base_mais_unidade', "adicional" = COALESCE("bonus", '5.00'),
    "bonus" = NULL, "meta" = NULL, "meta_quantidade" = NULL, "meta_por" = NULL
WHERE "descricao" ILIKE 'corrida%' AND "descricao" ILIKE '%vidro%' AND "descricao" LIKE '%+%';
--> statement-breakpoint
-- Assistência a terceiro: R$ 50 cobre 2 h, cada hora a mais + R$ 10.
UPDATE "servicos"
SET "calculo" = 'base_mais_hora', "adicional" = COALESCE("bonus", '10.00'), "horas_incluidas" = 2,
    "bonus" = NULL, "meta" = NULL, "meta_quantidade" = NULL, "meta_por" = NULL
WHERE "descricao" ILIKE 'assist%' AND ("descricao" ILIKE '%terceiro%' OR "descricao" ILIKE '%novo%');
--> statement-breakpoint
UPDATE "lancamentos_avulsos"
SET "calculo" = 'base_mais_unidade', "adicional" = COALESCE("bonus", '5.00')
WHERE "descricao" ILIKE 'corrida%' AND "descricao" ILIKE '%vidro%' AND "descricao" LIKE '%+%';
--> statement-breakpoint
UPDATE "lancamentos_avulsos"
SET "calculo" = 'base_mais_hora', "adicional" = COALESCE("bonus", '10.00'), "horas_incluidas" = 2
WHERE "descricao" ILIKE 'assist%' AND ("descricao" ILIKE '%terceiro%' OR "descricao" ILIKE '%novo%');
--> statement-breakpoint
-- Espelho e vidro fixo já pagam pelo tipo de envidraçamento. Viagem/carro vira ajuste manual.
DELETE FROM "servicos"
WHERE "descricao" IN ('Espelho unitário (pequeno)', 'Vidro fixo / móvel')
   OR ("descricao" ILIKE '%deslocamento%' AND "descricao" ILIKE '%carro%');
