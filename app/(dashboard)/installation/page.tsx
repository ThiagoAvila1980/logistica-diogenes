import { Hammer } from "lucide-react";
import { listServiceOrders } from "@/lib/data/orders";
import { getInstallationListingProgressForOrders } from "@/lib/data/installation-steps-batch";
import { getInstallationSummaries } from "@/lib/data/installation";
import { InstallationOrderIndex } from "@/components/installation/installation-order-index";
import { MeuDiaPanel } from "@/components/installation/meu-dia-panel";
import { PageHeading } from "@/components/dashboard/page-heading";
import { getSession } from "@/lib/auth/session";
import {
  isActiveInstallationListing,
  isInstallationIndexCandidate,
} from "@/lib/installation/filter-orders";
import { hasPendingInstallationWorkForInstaller } from "@/lib/installation/installation-installer-access";
import { canViewAllOrders, hasRole } from "@/lib/auth/permissions";
import { carregarComissaoDia } from "@/lib/data/comissao";
import { formatDiaCurto, hrefComDia, shiftIsoDate } from "@/lib/comissao/datas";
import { getSaoPauloIsoDate, resolveAgendaDate } from "@/lib/installation/agenda";

export default async function InstallationIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string }>;
}) {
  const params = await searchParams;
  const session = await getSession();
  const roles = session?.roles ?? [];
  const orders = await listServiceOrders();
  const viewAll = canViewAllOrders(roles);

  const candidates = orders.filter((order) =>
    isInstallationIndexCandidate(order, roles),
  );

  const listingByOs = await getInstallationListingProgressForOrders(
    candidates.map((order) => order.id),
  );

  const installationOrders = candidates.filter((order) => {
    const entry = listingByOs[order.id];
    if (!entry) {
      // Sem medição/items: gestor segue regra padrão; instalador não vê.
      if (!viewAll) return false;
      return isActiveInstallationListing(order, null);
    }
    const { items, ...progress } = entry;
    if (!viewAll && session) {
      return isActiveInstallationListing(order, progress, {
        hasOperatorPendingWork: hasPendingInstallationWorkForInstaller(
          items,
          session.userId,
        ),
      });
    }
    return isActiveInstallationListing(order, progress);
  });

  const installationStepsByOs = Object.fromEntries(
    Object.entries(listingByOs).map(([id, { items: _items, ...progress }]) => [
      id,
      progress,
    ]),
  );

  const isManager = viewAll;
  const canDelete = isManager;
  const installerIdFilter =
    !isManager && session ? session.userId : undefined;

  const summaries = await getInstallationSummaries(
    installationOrders.map((order) => order.id),
    installerIdFilter,
  );

  // Instalador não vê histórico: sempre o dia de hoje, mesmo com ?dia na URL.
  const hoje = getSaoPauloIsoDate();
  const dia = viewAll ? resolveAgendaDate(params.dia, hoje) : hoje;
  const comissao =
    session && hasRole(roles, "instalador") ? await carregarComissaoDia(dia) : null;
  const meuDia = session ? comissao?.porInstalador[session.userId] : undefined;

  return (
    <div className={meuDia ? "space-y-4 mobile-form-offset lg:pb-0" : "space-y-4"}>
      <PageHeading
        title="Instalação"
        count={installationOrders.length}
        description="Checklist da obra e o dia de comissão do instalador."
        icon={Hammer}
      />

      {session && meuDia && comissao ? (
        <MeuDiaPanel
          userId={session.userId}
          dataLabel={formatDiaCurto(dia)}
          dataIso={dia}
          anteriorHref={viewAll ? hrefComDia("/installation", shiftIsoDate(dia, -1)) : undefined}
          proximoHref={viewAll ? hrefComDia("/installation", shiftIsoDate(dia, 1)) : undefined}
          status={meuDia.status}
          lancamentos={meuDia.lancamentos}
          catalogo={comissao.catalogo}
          fechamento={meuDia.fechamento}
          canEdit
        />
      ) : null}

      <InstallationOrderIndex
        orders={installationOrders}
        summaries={summaries}
        installationStepsByOs={installationStepsByOs}
        canDelete={canDelete}
      />
    </div>
  );
}
