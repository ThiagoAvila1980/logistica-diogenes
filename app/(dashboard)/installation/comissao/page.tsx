import Link from "next/link";
import { Wallet } from "lucide-react";
import { MeuDiaPanel } from "@/components/installation/meu-dia-panel";
import { ComissaoAprovacao } from "@/components/installation/comissao-aprovacao";
import { ComissaoFolhasPendentes } from "@/components/installation/comissao-folhas-pendentes";
import { ComissaoSaldo } from "@/components/installation/comissao-saldo";
import { PageHeading } from "@/components/dashboard/page-heading";
import { getSession } from "@/lib/auth/session";
import { hasAnyRole, hasRole } from "@/lib/auth/permissions";
import {
  carregarComissaoDia,
  carregarDiasEmAberto,
  carregarPagamentos,
  carregarSaldos,
} from "@/lib/data/comissao";
import { carregarVaosSemFolhas } from "@/lib/data/comissao-folhas";
import { formatDiaCurto, hrefComDia, shiftIsoDate } from "@/lib/comissao/datas";
import { getSaoPauloIsoDate, resolveAgendaDate } from "@/lib/installation/agenda";
import { formatReais } from "@/lib/servicos/form";
import { cn } from "@/lib/utils";

const ROTA = "/installation/comissao";

export default async function ComissaoPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; instalador?: string }>;
}) {
  const session = await getSession();
  const params = await searchParams;
  const hoje = getSaoPauloIsoDate();
  const roles = session?.roles ?? [];
  const gestor = hasAnyRole(roles, ["admin", "gerente"]);
  // Instalador não vê histórico: sempre o dia de hoje, mesmo com ?dia na URL.
  const dia = gestor ? resolveAgendaDate(params.dia, hoje) : hoje;
  const admin = hasRole(roles, "admin");
  const proprio = session?.userId;

  const [comissao, saldos, diasEmAberto, vaosSemFolhas] = await Promise.all([
    carregarComissaoDia(dia),
    carregarSaldos(gestor ? undefined : proprio),
    gestor ? carregarDiasEmAberto() : new Map<string, string[]>(),
    admin ? carregarVaosSemFolhas(dia) : [],
  ]);

  const escolhido = gestor
    ? (comissao.instaladores.find((instalador) => instalador.id === params.instalador)?.id ??
      comissao.instaladores[0]?.id)
    : proprio;
  const diaInstalador = escolhido ? comissao.porInstalador[escolhido] : undefined;
  const instalador = comissao.instaladores.find((item) => item.id === escolhido);
  const pagamentos = gestor && escolhido ? await carregarPagamentos(escolhido) : [];
  const instaladorParam = gestor ? escolhido : undefined;

  return (
    <div className="space-y-4 mobile-form-offset lg:pb-0">
      <PageHeading
        title="Comissão"
        description={
          gestor
            ? "Fechamento do dia, aprovação do admin e saldo a pagar."
            : "Seu dia de hoje e o valor a receber."
        }
        icon={Wallet}
      />

      {admin ? <ComissaoFolhasPendentes vaos={vaosSemFolhas} /> : null}

      {gestor ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {comissao.instaladores.map((item) => {
            const saldo = saldos.get(item.id)?.aPagar ?? 0;
            const pendentes = diasEmAberto.get(item.id)?.length ?? 0;
            const ativo = item.id === escolhido;
            return (
              <Link
                key={item.id}
                href={hrefComDia(ROTA, dia, item.id)}
                className={cn(
                  "flex min-h-14 items-center justify-between gap-3 rounded-md border px-4 py-2",
                  ativo && "border-primary bg-primary/5",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-base font-medium">
                    {item.name}
                    {item.ativo ? "" : " (inativo)"}
                  </span>
                  {pendentes > 0 ? (
                    <span className="block text-sm text-warning-foreground">
                      {pendentes === 1 ? "1 dia a aprovar" : `${pendentes} dias a aprovar`}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right text-sm tabular-nums">
                  <span className="block font-medium">
                    {formatReais(comissao.porInstalador[item.id]?.fechamento.total ?? 0) || "R$ 0,00"}
                  </span>
                  {saldo > 0 ? (
                    <span className="block text-muted-foreground">a pagar {formatReais(saldo)}</span>
                  ) : null}
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {escolhido && diaInstalador ? (
        <>
          <MeuDiaPanel
            userId={escolhido}
            instaladorNome={instalador?.name}
            dataLabel={formatDiaCurto(dia)}
            dataIso={dia}
            anteriorHref={
              gestor ? hrefComDia(ROTA, shiftIsoDate(dia, -1), instaladorParam) : undefined
            }
            proximoHref={
              gestor ? hrefComDia(ROTA, shiftIsoDate(dia, 1), instaladorParam) : undefined
            }
            status={diaInstalador.status}
            lancamentos={diaInstalador.lancamentos}
            catalogo={comissao.catalogo}
            fechamento={diaInstalador.fechamento}
            canEdit={gestor || escolhido === proprio}
          />

          {diaInstalador.vaosSemFolhas > 0 && diaInstalador.status === "aberto" ? (
            <p
              role="alert"
              className="rounded-lg border border-warning-border bg-warning-muted p-4 text-base text-warning-foreground"
            >
              {diaInstalador.vaosSemFolhas === 1
                ? "1 vão deste dia está"
                : `${diaInstalador.vaosSemFolhas} vãos deste dia estão`}{" "}
              sem número de folhas. O dia só pode ser aprovado depois que o admin informar.
              {admin ? " Use o quadro “Vãos sem número de folhas”, no alto da página." : ""}
            </p>
          ) : null}

          {admin ? (
            <ComissaoAprovacao
              key={`${escolhido}-${dia}-${diaInstalador.status}`}
              userId={escolhido}
              dataIso={dia}
              status={diaInstalador.status}
              diaTerminou={dia < hoje}
              vaosSemFolhas={diaInstalador.vaosSemFolhas}
              totalCalculado={diaInstalador.fechamento.total}
            />
          ) : null}

          <ComissaoSaldo
            userId={escolhido}
            saldo={saldos.get(escolhido) ?? { aPagar: 0, diasAprovados: 0 }}
            diasEmAberto={(diasEmAberto.get(escolhido) ?? []).map((item) => ({
              dia: item,
              href: hrefComDia(ROTA, item, instaladorParam),
            }))}
            pagamentos={pagamentos}
            podePagar={admin}
          />
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum instalador ativo.</p>
      )}
    </div>
  );
}
