"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Plus, RotateCcw, Trash2 } from "lucide-react";
import { aprovarDiaAction, reabrirDiaAction } from "@/actions/comissao-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DiaStatus } from "@/lib/data/comissao";
import { formatReais } from "@/lib/servicos/form";

type AjusteRascunho = { descricao: string; valor: string };

function valorDoRascunho(valor: string): number {
  let normalizado = valor.trim().replace(/\s/g, "");
  if (!normalizado) return Number.NaN;
  // "1.234,56" e "100,50" no padrão brasileiro; "100.50" também é aceito.
  if (normalizado.includes(",")) normalizado = normalizado.replace(/\./g, "").replace(",", ".");
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : Number.NaN;
}

/** Aprovação do dia pelo admin, com ajustes manuais (viagem, bônus da sacada, correções). */
export function ComissaoAprovacao({
  userId,
  dataIso,
  status,
  diaTerminou,
  vaosSemFolhas,
  totalCalculado,
}: {
  userId: string;
  dataIso: string;
  status: DiaStatus;
  diaTerminou: boolean;
  vaosSemFolhas: number;
  totalCalculado: number;
}) {
  const router = useRouter();
  const [ajustes, setAjustes] = useState<AjusteRascunho[]>([]);
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function run(task: () => Promise<{ success: boolean; message?: string }>) {
    setPending(true);
    setErro(null);
    const result = await task();
    setPending(false);
    if (!result.success) {
      setErro(result.message ?? "Não foi possível salvar.");
      return;
    }
    setAjustes([]);
    router.refresh();
  }

  if (status === "pago") return null;

  if (status === "aprovado") {
    return (
      <section className="space-y-2 rounded-lg border p-4">
        <p className="text-base font-medium">Dia aprovado</p>
        <p className="text-sm text-muted-foreground">
          Reabrir apaga a aprovação para corrigir lançamentos. O dia volta para em aberto.
        </p>
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full sm:w-auto"
          disabled={pending}
          onClick={() => run(() => reabrirDiaAction({ userId, data: dataIso }))}
        >
          <RotateCcw className="mr-2 h-4 w-4" />
          Reabrir dia
        </Button>
        {erro ? <p className="text-base text-destructive">{erro}</p> : null}
      </section>
    );
  }

  if (!diaTerminou) {
    return (
      <section className="rounded-lg border p-4">
        <p className="text-sm text-muted-foreground">
          A aprovação fica liberada depois que o dia terminar.
        </p>
      </section>
    );
  }

  const somaAjustes = ajustes.reduce((soma, ajuste) => {
    const valor = valorDoRascunho(ajuste.valor);
    return Number.isFinite(valor) ? soma + valor : soma;
  }, 0);

  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <p className="text-base font-medium">Aprovar dia</p>
        <p className="text-sm text-muted-foreground">
          Ajuste entra para viagem, bônus da sacada ou correção. Valor negativo desconta.
        </p>
      </div>

      {ajustes.map((ajuste, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_7.5rem_3rem] gap-2">
          <Input
            aria-label="Descrição do ajuste"
            placeholder="Viagem"
            className="h-12 text-base"
            value={ajuste.descricao}
            disabled={pending}
            onChange={(event) =>
              setAjustes((atual) =>
                atual.map((item, i) => (i === index ? { ...item, descricao: event.target.value } : item)),
              )
            }
          />
          <Input
            aria-label="Valor do ajuste"
            inputMode="decimal"
            placeholder="100,00"
            className="h-12 text-base"
            value={ajuste.valor}
            disabled={pending}
            onChange={(event) =>
              setAjustes((atual) =>
                atual.map((item, i) => (i === index ? { ...item, valor: event.target.value } : item)),
              )
            }
          />
          <Button
            type="button"
            variant="outline"
            className="h-12 w-12"
            aria-label="Remover ajuste"
            disabled={pending}
            onClick={() => setAjustes((atual) => atual.filter((_, i) => i !== index))}
          >
            <Trash2 className="h-5 w-5" />
          </Button>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        className="h-12 w-full sm:w-auto"
        disabled={pending || ajustes.length >= 20}
        onClick={() => setAjustes((atual) => [...atual, { descricao: "", valor: "" }])}
      >
        <Plus className="mr-2 h-4 w-4" />
        Adicionar ajuste
      </Button>

      <div className="flex items-center justify-between gap-3 border-t pt-3">
        <span className="text-sm text-muted-foreground">Total a aprovar</span>
        <span className="text-lg font-semibold tabular-nums">
          {formatReais(totalCalculado + somaAjustes) || "R$ 0,00"}
        </span>
      </div>

      <Button
        type="button"
        className="h-12 w-full text-base"
        disabled={pending || vaosSemFolhas > 0}
        onClick={() =>
          run(() =>
            aprovarDiaAction({
              userId,
              data: dataIso,
              ajustes: ajustes.map((ajuste) => ({
                descricao: ajuste.descricao,
                valor: valorDoRascunho(ajuste.valor),
              })),
            }),
          )
        }
      >
        <BadgeCheck className="mr-2 h-5 w-5" />
        Aprovar dia
      </Button>
      {vaosSemFolhas > 0 ? (
        <p className="text-sm text-warning-foreground">
          Informe as folhas dos vãos deste dia para liberar a aprovação.
        </p>
      ) : null}
      {erro ? <p className="text-base text-destructive">{erro}</p> : null}
    </section>
  );
}
