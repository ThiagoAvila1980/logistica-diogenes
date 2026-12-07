"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import {
  addLancamentoAvulsoAction,
  removeLancamentoAvulsoAction,
} from "@/actions/comissao-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { CatalogoAvulso, DiaStatus, LancamentoDiaView } from "@/lib/data/comissao";
import type { FechamentoDia } from "@/lib/comissao/fechar";
import { campoAvulso } from "@/lib/comissao/regras";
import { formatReais } from "@/lib/servicos/form";

const STATUS_LABEL: Record<DiaStatus, string> = {
  aberto: "Em aberto",
  aprovado: "Aprovado",
  pago: "Pago",
};

export function DiaStatusBadge({ status }: { status: DiaStatus }) {
  return (
    <Badge variant={status === "aberto" ? "outline" : status === "aprovado" ? "warning" : "success"}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function FechamentoLinhas({ fechamento }: { fechamento: FechamentoDia }) {
  if (fechamento.linhas.length === 0) {
    return <p className="text-base text-muted-foreground">Nada neste dia.</p>;
  }

  return (
    <ul className="space-y-3">
      {fechamento.linhas.map((linha, index) => (
        <li
          key={`${linha.descricao}-${index}`}
          className="flex items-start justify-between gap-3 text-base"
        >
          <span className="min-w-0 leading-snug">{linha.descricao}</span>
          <span className="shrink-0 font-medium tabular-nums">
            {formatReais(linha.valor)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function MeuDiaPanel({
  userId,
  dataLabel,
  dataIso,
  anteriorHref,
  proximoHref,
  status,
  lancamentos,
  catalogo,
  fechamento,
  canEdit: podeEditar,
  instaladorNome,
}: {
  userId: string;
  dataLabel: string;
  dataIso: string;
  /** Sem os dois links não há navegação: o instalador só vê o dia de hoje. */
  anteriorHref?: string;
  proximoHref?: string;
  status: DiaStatus;
  lancamentos: LancamentoDiaView[];
  catalogo: CatalogoAvulso[];
  fechamento: FechamentoDia;
  canEdit: boolean;
  instaladorNome?: string;
}) {
  const router = useRouter();
  const canEdit = podeEditar && status === "aberto";
  const [servicoId, setServicoId] = useState("");
  const [quantidade, setQuantidade] = useState("1");
  const [horas, setHoras] = useState("2");
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const escolhido = catalogo.find((servico) => servico.id === servicoId);
  const campo = escolhido ? campoAvulso(escolhido.calculo) : "quantidade";
  const rotuloQuantidade =
    campo === "horas" ? "Horas" : campo === "pecas" ? "Peças de vidro" : "Quantidade";
  const total = formatReais(fechamento.total) || "R$ 0,00";

  async function run(task: () => Promise<{ success: boolean; message?: string }>) {
    setPending(true);
    setErro(null);
    const result = await task();
    setPending(false);
    if (!result.success) {
      setErro(result.message ?? "Não foi possível salvar.");
      return;
    }
    router.refresh();
  }

  return (
    <section className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-4">
      <div className="space-y-3">
        {anteriorHref && proximoHref ? (
          <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_3.5rem] gap-2">
            <Button asChild variant="outline" className="h-12 w-full px-0">
              <Link href={anteriorHref} aria-label="Dia anterior">
                <ChevronLeft className="h-5 w-5" />
              </Link>
            </Button>
            <div className="flex h-12 items-center justify-center rounded-md border bg-muted/40 px-2 text-center text-base font-semibold">
              <span className="inline-block first-letter:uppercase">{dataLabel}</span>
            </div>
            <Button asChild variant="outline" className="h-12 w-full px-0">
              <Link href={proximoHref} aria-label="Próximo dia">
                <ChevronRight className="h-5 w-5" />
              </Link>
            </Button>
          </div>
        ) : null}

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Meu dia</h2>
            {anteriorHref && proximoHref ? null : (
              <p className="text-base first-letter:uppercase">{dataLabel}</p>
            )}
            {instaladorNome ? (
              <p className="text-base text-muted-foreground">{instaladorNome}</p>
            ) : null}
          </div>
          <DiaStatusBadge status={status} />
        </div>

        {status !== "aberto" ? (
          <p className="text-sm text-muted-foreground">
            Dia {status === "pago" ? "pago" : "aprovado"} pelo admin. Os lançamentos não mudam mais.
          </p>
        ) : null}

        {lancamentos.length > 0 ? (
          <ul className="space-y-2">
            {lancamentos.map((lancamento) => (
              <li key={lancamento.id} className="flex items-center gap-2 rounded-md border p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium leading-snug">{lancamento.descricao}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {lancamento.horas != null
                      ? `${lancamento.horas.replace(".", ",")} h`
                      : `Qtd ${lancamento.quantidade}`}
                    {" · "}
                    {formatReais(lancamento.valor)}
                  </p>
                </div>
                {canEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-12 shrink-0"
                    disabled={pending}
                    aria-label={`Remover ${lancamento.descricao}`}
                    onClick={() =>
                      run(() =>
                        removeLancamentoAvulsoAction({
                          userId,
                          lancamentoId: lancamento.id,
                        }),
                      )
                    }
                  >
                    <Trash2 className="h-5 w-5" />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        {canEdit && catalogo.length > 0 ? (
          <form
            className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_9rem_8.5rem] md:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              if (!servicoId) return;
              const qtd = Math.min(999, Math.max(1, Math.trunc(Number(quantidade) || 1)));
              const horasNumero = Number(horas.replace(",", "."));
              void run(async () => {
                const result = await addLancamentoAvulsoAction({
                  userId,
                  data: dataIso,
                  servicoId,
                  quantidade: qtd,
                  horas: campo === "horas" && Number.isFinite(horasNumero) ? horasNumero : undefined,
                });
                if (result.success) {
                  setServicoId("");
                  setQuantidade("1");
                  setHoras("2");
                }
                return result;
              });
            }}
          >
            <Select
              aria-label="Adicionar lançamento"
              className="h-12 text-base"
              value={servicoId}
              disabled={pending}
              onChange={(event) => setServicoId(event.target.value)}
            >
              <option value="">Adicionar lançamento</option>
              {catalogo.map((servico) => (
                <option key={servico.id} value={servico.id}>
                  {servico.descricao}
                </option>
              ))}
            </Select>
            <label className="block space-y-1">
              <span className="text-sm text-muted-foreground">{rotuloQuantidade}</span>
              {campo === "horas" ? (
                <Input
                  aria-label="Horas"
                  inputMode="decimal"
                  className="h-12 text-base"
                  value={horas}
                  disabled={pending}
                  onChange={(event) => setHoras(event.target.value)}
                />
              ) : (
                <Input
                  aria-label={rotuloQuantidade}
                  inputMode="numeric"
                  className="h-12 text-base"
                  value={quantidade}
                  disabled={pending || !servicoId}
                  onChange={(event) => setQuantidade(event.target.value)}
                />
              )}
            </label>
            <Button type="submit" className="h-12 w-full text-base" disabled={pending || !servicoId}>
              Lançar
            </Button>
          </form>
        ) : null}

        {erro ? <p className="text-base text-destructive">{erro}</p> : null}

        <div className="rounded-lg border bg-card p-4 lg:hidden">
          <FechamentoLinhas fechamento={fechamento} />
        </div>
      </div>

      <aside className="mobile-action-bar fixed inset-x-0 z-30 border-t bg-card/95 px-4 py-3 backdrop-blur lg:static lg:rounded-lg lg:border lg:p-4">
        <div className="flex items-center justify-between gap-3 lg:block">
          <p className="text-sm text-muted-foreground">Total do dia</p>
          <p className="text-2xl font-semibold tabular-nums">{total}</p>
        </div>
        <div className="mt-4 hidden lg:block">
          <FechamentoLinhas fechamento={fechamento} />
        </div>
      </aside>
    </section>
  );
}
