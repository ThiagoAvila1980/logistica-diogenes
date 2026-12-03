import Link from "next/link";
import { Wallet } from "lucide-react";
import { MeuDiaPanel } from "@/components/installation/meu-dia-panel";
import { PageHeading } from "@/components/dashboard/page-heading";
import { getSession } from "@/lib/auth/session";
import { hasAnyRole } from "@/lib/auth/permissions";
import { carregarComissaoDia } from "@/lib/data/comissao";
import { formatDiaCurto, hrefComDia, shiftIsoDate } from "@/lib/comissao/datas";
import { getSaoPauloIsoDate, resolveAgendaDate } from "@/lib/installation/agenda";
import { formatReais } from "@/lib/servicos/form";
import { cn } from "@/lib/utils";

export default async function ComissaoPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; instalador?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const hoje = getSaoPauloIsoDate();
  const dia = resolveAgendaDate(params.dia, hoje);
  const comissao = await carregarComissaoDia(dia);
  const gestor = hasAnyRole(session?.roles ?? [], ["admin", "gerente"]);
  const proprio = session?.userId;
  const escolhido = gestor
    ? comissao.instaladores.find((instalador) => instalador.id === params.instalador)?.id ??
      comissao.instaladores[0]?.id
    : proprio;
  const diaInstalador = escolhido ? comissao.porInstalador[escolhido] : undefined;
  const nome = comissao.instaladores.find((instalador) => instalador.id === escolhido)?.name;

  return (
    <div className="space-y-4 mobile-form-offset lg:pb-0">
      <PageHeading
        title="Comissão"
        description="Fechamento do dia: peças confirmadas, serviços do vão e lançamentos avulsos."
        icon={Wallet}
      />

      {gestor ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {comissao.instaladores.map((instalador) => {
            const total = comissao.porInstalador[instalador.id]?.fechamento.total ?? 0;
            const ativo = instalador.id === escolhido;
            return (
              <Link
                key={instalador.id}
                href={hrefComDia("/installation/comissao", dia, instalador.id)}
                className={cn(
                  "flex h-14 items-center justify-between gap-3 rounded-md border px-4",
                  ativo && "border-primary bg-primary/5",
                )}
              >
                <span className="min-w-0 truncate text-base font-medium">{instalador.name}</span>
                <span className="shrink-0 text-sm font-medium tabular-nums">
                  {formatReais(total) || "R$ 0,00"}
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {escolhido && diaInstalador ? (
        <MeuDiaPanel
          userId={escolhido}
          instaladorNome={nome}
          dataLabel={formatDiaCurto(dia)}
          dataIso={dia}
          anteriorHref={hrefComDia("/installation/comissao", shiftIsoDate(dia, -1), gestor ? escolhido : undefined)}
          proximoHref={hrefComDia("/installation/comissao", shiftIsoDate(dia, 1), gestor ? escolhido : undefined)}
          deslocamentoCarro={diaInstalador.deslocamentoCarro}
          lancamentos={diaInstalador.lancamentos}
          catalogo={comissao.catalogo}
          fechamento={diaInstalador.fechamento}
          canEdit={gestor || escolhido === proprio}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum instalador ativo.</p>
      )}
    </div>
  );
}
