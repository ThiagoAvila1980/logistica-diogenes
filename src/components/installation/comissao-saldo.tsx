"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Wallet } from "lucide-react";
import { registrarPagamentoAction } from "@/actions/comissao-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDiaCurto } from "@/lib/comissao/datas";
import type { PagamentoView, SaldoComissao } from "@/lib/data/comissao";
import { formatReais } from "@/lib/servicos/form";

const DATA_PAGAMENTO = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** Saldo a pagar do instalador, dias a aprovar e histórico de pagamentos. */
export function ComissaoSaldo({
  userId,
  saldo,
  diasEmAberto,
  pagamentos,
  podePagar,
}: {
  userId: string;
  saldo: SaldoComissao;
  diasEmAberto: { dia: string; href: string }[];
  pagamentos: PagamentoView[];
  podePagar: boolean;
}) {
  const router = useRouter();
  const [observacao, setObservacao] = useState("");
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function pagar() {
    setPending(true);
    setErro(null);
    const result = await registrarPagamentoAction({ userId, observacao: observacao.trim() || undefined });
    setPending(false);
    if (!result.success) {
      setErro(result.message);
      return;
    }
    setObservacao("");
    router.refresh();
  }

  return (
    <section className="space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-muted-foreground" />
          <p className="text-base font-medium">A pagar</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-semibold tabular-nums">
            {formatReais(saldo.aPagar) || "R$ 0,00"}
          </p>
          <p className="text-sm text-muted-foreground">
            {saldo.diasAprovados === 1 ? "1 dia aprovado" : `${saldo.diasAprovados} dias aprovados`}
          </p>
        </div>
      </div>

      {podePagar && saldo.diasAprovados > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Input
            aria-label="Observação do pagamento"
            placeholder="Observação (opcional): Pix, dinheiro…"
            className="h-12 text-base"
            value={observacao}
            maxLength={500}
            disabled={pending}
            onChange={(event) => setObservacao(event.target.value)}
          />
          <Button type="button" className="h-12 text-base" disabled={pending} onClick={pagar}>
            Registrar pagamento
          </Button>
        </div>
      ) : null}
      {erro ? <p className="text-base text-destructive">{erro}</p> : null}

      {diasEmAberto.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Dias com trabalho esperando aprovação</p>
          <div className="flex flex-wrap gap-2">
            {diasEmAberto.map(({ dia, href }) => (
              <Button key={dia} asChild variant="outline" className="h-10 capitalize">
                <Link href={href}>{formatDiaCurto(dia)}</Link>
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      {pagamentos.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">Pagamentos</p>
          <ul className="space-y-2">
            {pagamentos.map((pagamento) => (
              <li key={pagamento.id} className="flex items-start justify-between gap-3 text-base">
                <span className="min-w-0">
                  {DATA_PAGAMENTO.format(new Date(pagamento.pagoEm))}
                  {pagamento.observacao ? (
                    <span className="block text-sm text-muted-foreground">{pagamento.observacao}</span>
                  ) : null}
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatReais(pagamento.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
