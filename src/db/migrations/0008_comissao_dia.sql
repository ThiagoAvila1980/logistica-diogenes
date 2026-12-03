CREATE TABLE "dias_instalador" (
	"user_id" uuid NOT NULL,
	"data" date NOT NULL,
	"deslocamento_carro" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dias_instalador_user_id_data_pk" PRIMARY KEY("user_id","data")
);
--> statement-breakpoint
CREATE TABLE "lancamentos_avulsos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"data" date NOT NULL,
	"servico_id" uuid,
	"quantidade" integer DEFAULT 1 NOT NULL,
	"horas" numeric(6, 2),
	"descricao" varchar(255) NOT NULL,
	"valor" numeric(12, 2) NOT NULL,
	"tempo" varchar(64),
	"meta" varchar(64),
	"bonus" numeric(12, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dias_instalador" ADD CONSTRAINT "dias_instalador_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos_avulsos" ADD CONSTRAINT "lancamentos_avulsos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamentos_avulsos" ADD CONSTRAINT "lancamentos_avulsos_servico_id_servicos_id_fk" FOREIGN KEY ("servico_id") REFERENCES "public"."servicos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_lancamentos_avulsos_user_data" ON "lancamentos_avulsos" USING btree ("user_id","data");
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '2 h', "meta" = '2 box por período', "bonus" = '5.00' WHERE "descricao" = 'BOX PADRÃO F1' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '2,5 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX F2' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '35.00', "tempo" = '3 h', "meta" = '3 por dia', "bonus" = '7.00' WHERE "descricao" = 'BOX TETO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '3 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX DE GIRO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '35.00', "tempo" = '3 h', "meta" = '3 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX DE GIRO - TETO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '3 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX DE GIRO PADRÃO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '65.00', "tempo" = '3 h', "meta" = '4 por dia', "bonus" = '10.00' WHERE "descricao" = 'Porta de giro' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '20.00', "tempo" = '1,5 h', "meta" = '5 por dia', "bonus" = '5.00' WHERE "descricao" = 'JANELA DE CORRER 2 FOLHAS' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '20.00', "tempo" = '2 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'JANELA CORRER 4 FOLHAS' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '50.00', "tempo" = '2 h', "meta" = '5 por dia', "bonus" = '5.00' WHERE "descricao" = 'Vidro Fixo' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '80.00', "tempo" = '4 a 5 folhas por dia', "meta" = '4 por dia', "bonus" = '10.00' WHERE "descricao" = 'Porta sistema deslizante' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '2 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX DE CANTO PADRÃO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '35.00', "tempo" = '3 h', "meta" = '3 por dia', "bonus" = '7.00' WHERE "descricao" = 'BOX DE CANTO TETO' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '2,5 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX ELEGANCE' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '26.00', "tempo" = '2,5 h', "meta" = '4 por dia', "bonus" = '5.00' WHERE "descricao" = 'BOX SLIDER' AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "valor_peca" = '25.00' WHERE "descricao" IN ('Espelho Bisotê', 'ESPELHO COM LED', 'Espelho Lapidado', 'ESPELHO ORGÂNICO', 'ESPELHO REDONDO') AND "valor_peca" IS NULL;
--> statement-breakpoint
UPDATE "tipo_envidracamento" SET "bonus" = '5.00' WHERE "descricao" IN ('Sacada', 'Sacada Reiki') AND "bonus" IS NULL;