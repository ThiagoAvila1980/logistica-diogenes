"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Hammer,
  GlassWater,
  Sparkles,
  BadgeCheck,
  CalendarCheck,
  ImageOff,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { completeInstallationVaoAction } from "@/actions/installation-step-actions";
import { InstallationStepPhotoButton } from "@/components/installation/installation-step-photo-button";
import { StageProblemReport } from "@/components/workflow/stage-problem-report";
import { DrawingPreview } from "@/components/production/drawing-preview";
import { MeasurementDimensionsSummary } from "@/components/field/measurement-item-view";
import type { MeasurementLineItem, InstallationDailyNote } from "@/lib/workflow/schemas";
import { formatVaoServicoLabel } from "@/lib/measurement/vao-servicos";
import { formatReais } from "@/lib/servicos/form";
import type { MeasurementLookups } from "@/lib/data/lookup-types";
import {
  buildVaoItemSubtitle,
  formatVaoItemFullLabel,
  getVaoNumber,
} from "@/lib/measurement/vao-item-subtitle";
import { InstallationDailyNotes } from "@/components/installation/installation-daily-notes";
import { VaoInstallerSelect } from "@/components/installation/vao-installer-select";
import { VaoUpstreamObservations } from "@/components/workflow/upstream-observations";
import { collectVaoUpstreamObservations } from "@/lib/workflow/upstream-observations";
import { formatBrDateTime } from "@/lib/date-format";
import type { InstallerOption } from "@/lib/data/installers-db";
import { CompleteInstallationVaoDialog } from "@/components/installation/complete-installation-vao-dialog";
import { Button } from "@/components/ui/button";
import {
  getStepAuditMeta,
  StepAuditLine,
} from "@/components/audit/step-audit-hint";
import type { StepCompletionMetaMap } from "@/lib/audit/format-step-audit";
import {
  applicableInstallationSteps,
  espelhoTipoIdsFromDescricoes,
  installationStepApplies,
} from "@/lib/workflow/espelho-vao";

type InstStep = "estrutural" | "vidros" | "acabamento";

const INST_STEPS: {
  key: InstStep;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
}[] = [
  { key: "estrutural", label: "Estrutural", shortLabel: "Estr.", icon: Hammer },
  { key: "vidros", label: "Vidros", shortLabel: "Vidr.", icon: GlassWater },
  { key: "acabamento", label: "Acabamento", shortLabel: "Acab.", icon: Sparkles },
];

type ItemInstProgress = Record<InstStep, boolean>;
type ItemInstPhotos = Partial<Record<InstStep, string[]>>;

function getItemInstProgress(item: MeasurementLineItem): ItemInstProgress {
  return {
    estrutural: item.installationProgress?.estrutural ?? false,
    vidros: item.installationProgress?.vidros ?? false,
    acabamento: item.installationProgress?.acabamento ?? false,
  };
}

function isItemConcluded(item: MeasurementLineItem): boolean {
  return item.installationProgress?.concluido === true;
}

function getItemInstGates(
  item: MeasurementLineItem,
  isLatePhase: boolean,
  itemProgress: ItemInstProgress,
): Record<InstStep, { unlocked: boolean; reason: string | null }> {
  const cut = item.cuttingProgress ?? { corte: false, embalagem: false, acessorios: false, vidros: false };
  const trans = item.transportProgress ?? { perfilEstrutural: false, perfilTotal: false, acessorios: false, vidros: false };

  const estruturalOk = cut.corte || isLatePhase;
  const vidrosOk = trans.vidros || isLatePhase;
  const acabamentoOk = itemProgress.vidros || isLatePhase;

  return {
    estrutural: {
      unlocked: estruturalOk,
      reason: estruturalOk ? null : "Aguardando corte deste vão",
    },
    vidros: {
      unlocked: vidrosOk,
      reason: vidrosOk ? null : "Aguardando entrega dos vidros pelo motorista",
    },
    acabamento: {
      unlocked: acabamentoOk,
      reason: acabamentoOk ? null : "Aguardando instalação dos vidros deste vão",
    },
  };
}

/** Painel inline de mídia de um vão — desenhos e fotos */
function VaoMediaPanel({
  item,
  vaoNumber,
  lookups,
  stepPhotos,
}: {
  item: MeasurementLineItem;
  vaoNumber: number;
  lookups?: MeasurementLookups;
  /** Fotos de evidência por etapa da instalação (estado ao vivo). */
  stepPhotos: ItemInstPhotos;
}) {
  const allDrawings =
    item.drawings && item.drawings.length > 0
      ? item.drawings
      : item.drawingUrl
        ? [{ id: "__legacy__", url: item.drawingUrl }]
        : [];

  const photos = item.photos ?? [];

  const installationPhotoGroups = INST_STEPS.map(({ key, label }) => ({
    key,
    label,
    urls: stepPhotos[key] ?? [],
  })).filter((group) => group.urls.length > 0);
  const totalInstallationPhotos = installationPhotoGroups.reduce(
    (sum, group) => sum + group.urls.length,
    0,
  );

  // Carrossel único percorrendo todas as fotos da instalação (todas as etapas).
  const installationGallery = installationPhotoGroups.flatMap((group) =>
    group.urls.map((url, idx) => ({
      src: url,
      alt: `${group.label} — foto ${idx + 1} — Vão ${vaoNumber}`,
    })),
  );

  const drawingGallery = allDrawings.map((d, idx) => ({
    src: d.url,
    alt: `Desenho ${idx + 1} — Vão ${vaoNumber}`,
  }));

  const photoGallery = photos.map((url, idx) => ({
    src: url,
    alt: `Foto ${idx + 1} — Vão ${vaoNumber}`,
  }));

  const hasMedia =
    allDrawings.length > 0 ||
    photos.length > 0 ||
    totalInstallationPhotos > 0;

  return (
    <div className="mt-3 space-y-3 border-t pt-3">
      {/* Dimensões e especificações */}
      <MeasurementDimensionsSummary
        item={item}
        lookups={lookups}
        variant="inline"
        showObservacao={false}
      />

      {/* Desenhos */}
      {allDrawings.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {allDrawings.length === 1 ? "Desenho" : `Desenhos (${allDrawings.length})`}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {allDrawings.map((d, dIdx) => (
              <div key={d.id} className="overflow-hidden rounded-lg border bg-muted/30">
                <DrawingPreview
                  src={d.url}
                  alt={`Desenho ${dIdx + 1} — Vão ${vaoNumber}`}
                  variant="thumbnail"
                  gallery={drawingGallery}
                  galleryIndex={dIdx}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fotos */}
      {photos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {photos.length === 1 ? "Foto" : `Fotos (${photos.length})`}
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((url, pIdx) => (
              <div key={url} className="overflow-hidden rounded-lg border bg-muted/30">
                <DrawingPreview
                  src={url}
                  alt={`Foto ${pIdx + 1} — Vão ${vaoNumber}`}
                  variant="thumbnail"
                  gallery={photoGallery}
                  galleryIndex={pIdx}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fotos da instalação (evidência por etapa) */}
      {installationPhotoGroups.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Fotos da instalação ({totalInstallationPhotos})
          </p>
          {installationPhotoGroups.map((group, groupIdx) => {
            const galleryOffset = installationPhotoGroups
              .slice(0, groupIdx)
              .reduce((sum, g) => sum + g.urls.length, 0);
            return (
              <div key={group.key} className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {group.label} ({group.urls.length})
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {group.urls.map((url, gIdx) => (
                    <div
                      key={`${url}-${gIdx}`}
                      className="overflow-hidden rounded-lg border bg-muted/30"
                    >
                      <DrawingPreview
                        src={url}
                        alt={`${group.label} — foto ${gIdx + 1} — Vão ${vaoNumber}`}
                        variant="thumbnail"
                        gallery={installationGallery}
                        galleryIndex={galleryOffset + gIdx}
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Sem mídia */}
      {!hasMedia && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ImageOff className="h-3.5 w-3.5 shrink-0" />
          Nenhum desenho ou foto registrado neste vão.
        </div>
      )}
    </div>
  );
}

type Props = {
  osId: string;
  osStatus: string;
  items: MeasurementLineItem[];
  dailyNotes?: InstallationDailyNote[];
  lookups?: MeasurementLookups;
  installers?: InstallerOption[];
  canAssignInstaller?: boolean;
  /** Só preenchido para admin */
  stepAuditMeta?: StepCompletionMetaMap;
  /** ISO da conclusão da OS, quando o último vão já foi confirmado. */
  concludedAt?: string | null;
};

export function InstallationChecklist({
  osId,
  osStatus,
  items,
  dailyNotes = [],
  lookups,
  installers = [],
  canAssignInstaller = false,
  stepAuditMeta,
  concludedAt = null,
}: Props) {
  const isLatePhase =
    osStatus.startsWith("instalacao") || osStatus === "concluido";
  const espelhoTipoIds = espelhoTipoIdsFromDescricoes(
    lookups?.tipoEnvidracamento ?? [],
  );
  const columnSteps = INST_STEPS.filter((step) =>
    items.some((item) => installationStepApplies(item, step.key, espelhoTipoIds)),
  );

  const [progress, setProgress] = useState<Record<string, ItemInstProgress>>(
    () =>
      Object.fromEntries(items.map((item) => [item.id, getItemInstProgress(item)])),
  );
  const [photos, setPhotos] = useState<Record<string, ItemInstPhotos>>(() =>
    Object.fromEntries(
      items.map((item) => [item.id, item.installationStepPhotos ?? {}]),
    ),
  );
  const [concludedIds, setConcludedIds] = useState<Set<string>>(
    () => new Set(items.filter(isItemConcluded).map((item) => item.id)),
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [pendingComplete, setPendingComplete] = useState<{
    itemId: string;
    vaoLabel: string;
    vaoSpec: string;
    servicosExecutados: string[];
  } | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);
  /** Serviços confirmados nesta sessão, até a página recarregar os dados do servidor. */
  const [executadosLocal, setExecutadosLocal] = useState<Record<string, string[]>>({});
  const [osConcludedAt, setOsConcludedAt] = useState<string | null>(concludedAt);

  const activeItems = items.filter((item) => !concludedIds.has(item.id));
  const concludedItems = items.filter((item) => concludedIds.has(item.id));

  const allActiveStepsDone = activeItems.every((item) =>
    applicableInstallationSteps(item, espelhoTipoIds).every(
      (step) => progress[item.id]?.[step],
    ),
  );
  const allVaosConcluded = items.length > 0 && concludedIds.size === items.length;

  function toggleExpand(itemId: string) {
    setExpandedId((prev) => (prev === itemId ? null : itemId));
  }

  function handleStepCompleted(itemId: string, step: InstStep, photoUrls: string[]) {
    setProgress((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId]!, [step]: true },
    }));
    setPhotos((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], [step]: photoUrls },
    }));
  }

  async function handleConfirmComplete() {
    if (!pendingComplete) return;
    setIsCompleting(true);
    setStepError(null);

    let result: Awaited<ReturnType<typeof completeInstallationVaoAction>> | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        result = await completeInstallationVaoAction({
          osId,
          itemId: pendingComplete.itemId,
          servicosExecutados: pendingComplete.servicosExecutados,
        });
        break;
      } catch {
        if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
      }
    }

    if (!result) {
      setStepError("Falha de conexão. Verifique sua internet e tente novamente.");
    } else if (result.success) {
      setConcludedIds((prev) => new Set(prev).add(pendingComplete.itemId));
      setExecutadosLocal((prev) => ({
        ...prev,
        [pendingComplete.itemId]: pendingComplete.servicosExecutados,
      }));
      if (result.osConcludedAt) setOsConcludedAt(result.osConcludedAt);
      setPendingComplete(null);
    } else {
      setStepError(result.message);
    }
    setIsCompleting(false);
  }

  function toggleServicoPendente(servicoId: string) {
    setPendingComplete((atual) => {
      if (!atual) return atual;
      const marcado = atual.servicosExecutados.includes(servicoId);
      return {
        ...atual,
        servicosExecutados: marcado
          ? atual.servicosExecutados.filter((id) => id !== servicoId)
          : [...atual.servicosExecutados, servicoId],
      };
    });
  }

  const servicosPendentes =
    pendingComplete
      ? (items.find((item) => item.id === pendingComplete.itemId)?.servicos ?? []).map(
          (servico) => ({ servicoId: servico.servicoId, label: formatVaoServicoLabel(servico) }),
        )
      : [];

  function renderVaoCard(item: MeasurementLineItem, index: number, readOnly = false) {
    const itemProgress = progress[item.id] ?? { estrutural: false, vidros: false, acabamento: false };
    const gates = getItemInstGates(item, isLatePhase, itemProgress);
    const itemSteps = applicableInstallationSteps(item, espelhoTipoIds);
    const doneSteps = itemSteps.filter((key) => itemProgress[key]).length;
    const itemStepsComplete = doneSteps === itemSteps.length;
    const itemConcluded = concludedIds.has(item.id);
    const subtitle = buildVaoItemSubtitle(item, index, lookups);
    const fullLabel = formatVaoItemFullLabel(subtitle);
    const vaoNumber = getVaoNumber(item, index);
    const isExpanded = expandedId === item.id;
    const servicos = item.servicos ?? [];
    const upstreamVaoNotes = collectVaoUpstreamObservations({
      stage: "installation",
      itemObservacao: item.observacao,
      driverObservacoes: item.transportProgress?.observacoes,
    });

    return (
      <div
        key={item.id}
        className={cn(
          "rounded-lg border transition-colors",
          itemConcluded
            ? "border-success-border bg-success-muted"
            : itemStepsComplete
              ? "border-amber-500/40 bg-amber-500/5"
              : "border-border bg-card",
        )}
      >
        <div className="flex w-full items-center gap-2 px-3 py-2.5">
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => toggleExpand(item.id)}
            aria-expanded={isExpanded}
          >
            <div className="flex items-center gap-2">
              <p
                className={cn(
                  "text-xs font-semibold leading-tight",
                  itemConcluded ? "text-success-foreground" : "text-foreground",
                )}
              >
                Vão {vaoNumber}
              </p>
              {itemConcluded && (
                <Badge variant="outline" className="border-success-border text-[10px] text-success-foreground">
                  Concluído
                </Badge>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground" title={fullLabel}>
              {subtitle.spec}
            </p>
            {subtitle.dims ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground tabular-nums" title={subtitle.dims}>
                {subtitle.dims}
              </p>
            ) : null}
            {item.comissaoPeca?.valor ? (
              <p className="mt-1 text-sm font-medium tabular-nums">
                {formatReais(item.comissaoPeca.valor)}
                {item.comissaoPeca.porFolha
                  ? ` por folha × ${item.folhas ?? 0}`
                  : ` por peça${item.qty > 1 ? ` × ${item.qty}` : ""}`}
              </p>
            ) : null}
          </button>

          <div className="hidden items-center gap-3 sm:flex">
            {INST_STEPS.filter(({ key }) => itemSteps.includes(key)).map(({ key, label: stepLabel, shortLabel }) => {
              const done = itemProgress[key];
              const gate = gates[key];
              const isLocked = !readOnly && !gate.unlocked && !done;

              return (
                <div key={key} className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">{shortLabel}</span>
                  {isLocked || (readOnly && !done) ? (
                    <span title={isLocked ? (gate.reason ?? undefined) : undefined}>
                      {isLocked ? (
                        <Lock className="h-3.5 w-3.5 text-muted-foreground/50" />
                      ) : (
                        <Lock className="h-3.5 w-3.5 text-muted-foreground/30" />
                      )}
                    </span>
                  ) : (
                    <InstallationStepPhotoButton
                      osId={osId}
                      itemId={item.id}
                      step={key}
                      stepLabel={stepLabel}
                      vaoNumber={vaoNumber}
                      done={done}
                      photoUrls={photos[item.id]?.[key]}
                      auditMeta={
                        done
                          ? getStepAuditMeta(stepAuditMeta, item.id, key)
                          : undefined
                      }
                      onCompleted={(urls) =>
                        handleStepCompleted(item.id, key, urls)
                      }
                      onError={setStepError}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 sm:hidden">
            {itemConcluded || itemStepsComplete ? (
              <CheckCircle2
                className={cn("h-4 w-4 shrink-0", itemConcluded ? "text-success" : "text-amber-500")}
              />
            ) : (
              <Badge variant="outline" className="shrink-0 text-xs">
                {doneSteps}/3
              </Badge>
            )}
          </div>

          <button
            type="button"
            className="ml-1 shrink-0 text-muted-foreground"
            onClick={() => toggleExpand(item.id)}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? "Recolher" : "Expandir"} vão ${vaoNumber}`}
          >
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>

        <VaoUpstreamObservations
          observations={upstreamVaoNotes}
          compact={!isExpanded}
          className="mx-3 mb-2"
        />

        {item.installationProgress?.completedAt && (
          <p className="mx-3 mb-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CalendarCheck className="h-3.5 w-3.5 shrink-0 text-success" />
            <span>
              Concluído em{" "}
              <span className="font-medium tabular-nums text-foreground">
                {formatBrDateTime(item.installationProgress.completedAt)}
              </span>
            </span>
          </p>
        )}

        {(canAssignInstaller || item.installationProgress?.installerId) && (
          <div className="border-t px-3 py-2">
            <VaoInstallerSelect
              osId={osId}
              itemId={item.id}
              vaoNumber={vaoNumber}
              installerId={item.installationProgress?.installerId ?? null}
              installerName={
                item.installationProgress?.installerId
                  ? (installers.find((i) => i.id === item.installationProgress?.installerId)?.name ?? null)
                  : null
              }
              scheduledInstallationDate={
                item.installationProgress?.scheduledInstallationDate ?? null
              }
              installers={installers}
              canChange={canAssignInstaller && !readOnly}
            />
          </div>
        )}

        {!readOnly && (
          <div className="grid grid-cols-2 gap-1.5 px-3 pb-2.5 sm:hidden">
            {INST_STEPS.filter(({ key }) => itemSteps.includes(key)).map(({ key, label: stepLabel, icon: Icon }) => {
              const done = itemProgress[key];
              const gate = gates[key];
              const isLocked = !gate.unlocked && !done;

              return (
                <div
                  key={key}
                  className={cn(
                    "flex items-center gap-2 rounded-md border px-3 py-2.5 transition-colors",
                    done
                      ? "border-success-border bg-success-muted"
                      : isLocked
                        ? "border-border bg-muted/30 opacity-60"
                        : "border-border bg-background",
                  )}
                >
                  {isLocked ? (
                    <Lock className="h-4 w-4 text-muted-foreground/50" />
                  ) : done ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : (
                    <Icon className="h-4 w-4 text-success/70" />
                  )}
                  <div className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block text-xs font-semibold leading-tight",
                        done
                          ? "text-success-foreground"
                          : isLocked
                            ? "text-muted-foreground/60"
                            : "text-foreground",
                      )}
                    >
                      {stepLabel}
                    </span>
                    {isLocked && (
                      <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground/60">
                        {gate.reason}
                      </p>
                    )}
                    {done && (
                      <StepAuditLine
                        meta={getStepAuditMeta(stepAuditMeta, item.id, key)}
                        className="mt-0.5 text-[10px] leading-tight text-muted-foreground"
                      />
                    )}
                  </div>
                  {!isLocked && (
                    <InstallationStepPhotoButton
                      osId={osId}
                      itemId={item.id}
                      step={key}
                      stepLabel={stepLabel}
                      vaoNumber={vaoNumber}
                      done={done}
                      photoUrls={photos[item.id]?.[key]}
                      auditMeta={
                        done
                          ? getStepAuditMeta(stepAuditMeta, item.id, key)
                          : undefined
                      }
                      onCompleted={(urls) =>
                        handleStepCompleted(item.id, key, urls)
                      }
                      onError={setStepError}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!readOnly && itemStepsComplete && !itemConcluded && (
          <div className="border-t px-3 py-2.5">
            <Button
              type="button"
              className="h-12 w-full text-base"
              onClick={() =>
                setPendingComplete({
                  itemId: item.id,
                  vaoLabel: `Vão ${vaoNumber}`,
                  vaoSpec: subtitle.spec,
                  // Serviço que saiu do catálogo (ex.: espelho e vidro fixo, que pagam pelo tipo)
                  // começa desmarcado para não pagar a mesma peça duas vezes.
                  servicosExecutados: servicos
                    .filter(
                      (servico) =>
                        !lookups?.servicosVao ||
                        lookups.servicosVao.some((option) => option.id === servico.servicoId),
                    )
                    .map((servico) => servico.servicoId),
                })
              }
            >
              <BadgeCheck className="mr-2 h-4 w-4" />
              Concluir vão
            </Button>
          </div>
        )}

        {isExpanded && servicos.length > 0 && (
          <div className="space-y-2 px-3 pb-3">
            <p className="text-sm font-medium text-muted-foreground">Serviços do vão</p>
            {servicos.map((servico) => {
              const feito = executadosLocal[item.id]
                ? executadosLocal[item.id].includes(servico.servicoId)
                : servico.executado === true;
              const status = itemConcluded
                ? feito
                  ? "Feito"
                  : "Não feito"
                : "Confirmar ao concluir";
              return (
                <div
                  key={servico.servicoId}
                  className={cn(
                    "flex min-h-12 w-full items-center justify-between gap-3 rounded-md border px-4 py-2 text-base",
                    itemConcluded && feito && "border-success/40 bg-success/5",
                    itemConcluded && !feito && "text-muted-foreground",
                  )}
                >
                  <span className="min-w-0 leading-snug">{formatVaoServicoLabel(servico)}</span>
                  <span className="shrink-0 text-sm font-semibold">{status}</span>
                </div>
              );
            })}
          </div>
        )}

        {isExpanded && (
          <div className="px-3 pb-3">
            <VaoMediaPanel
              item={item}
              vaoNumber={vaoNumber}
              lookups={lookups}
              stepPhotos={photos[item.id] ?? item.installationStepPhotos ?? {}}
            />
          </div>
        )}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Nenhum vão registrado nesta medição.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-3 text-base">
          <span className="flex items-center gap-2">
            <Hammer className="h-4 w-4 text-success" />
            Instalação por vão
          </span>
          {/* Barra de progresso */}
          <div className="flex items-center gap-1.5">
            {columnSteps.map(({ key, shortLabel }) => {
              const applicable = activeItems.filter((item) =>
                installationStepApplies(item, key, espelhoTipoIds),
              );
              const doneCount = applicable.filter((i) => progress[i.id]?.[key]).length;
              const totalActive = applicable.length;
              const isAll = totalActive > 0 && doneCount === totalActive;
              return (
                <div
                  key={key}
                  className="flex flex-col items-center gap-0.5"
                  title={`${shortLabel}: ${doneCount}/${totalActive || items.length}`}
                >
                  <div
                    className={cn(
                      "h-1.5 w-10 rounded-full transition-colors",
                      isAll
                        ? "bg-success"
                        : doneCount > 0
                          ? "bg-success/40"
                          : "bg-muted",
                    )}
                  />
                </div>
              );
            })}
          </div>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3">
        <StageProblemReport osId={osId} stage="installation" />

        {stepError && (
          <Alert variant="destructive">
            <AlertDescription>{stepError}</AlertDescription>
          </Alert>
        )}

        {/* Vãos em andamento */}
        {activeItems.length > 0 && (
          <div className="space-y-2">
            {activeItems.map((item) => renderVaoCard(item, items.indexOf(item)))}
          </div>
        )}

        {/* Vãos concluídos */}
        {concludedItems.length > 0 && (
          <div className="space-y-2">
            {activeItems.length > 0 && (
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Concluídos ({concludedItems.length})
              </p>
            )}
            {concludedItems.map((item) => renderVaoCard(item, items.indexOf(item), true))}
          </div>
        )}

        <InstallationDailyNotes osId={osId} initialNotes={dailyNotes} />

        {allVaosConcluded && (
          <Alert variant="success">
            <BadgeCheck className="h-4 w-4" />
            <AlertDescription>
              Instalação concluída! Todos os vãos foram confirmados e enviados para concluídos.
              {osConcludedAt
                ? ` OS concluída em ${formatBrDateTime(osConcludedAt)}.`
                : ""}
            </AlertDescription>
          </Alert>
        )}

        {allActiveStepsDone && !allVaosConcluded && activeItems.length > 0 && (
          <Alert>
            <AlertDescription>
              Todas as fases foram registradas. Confirme cada vão com o botão &quot;Concluir vão&quot; para finalizar.
            </AlertDescription>
          </Alert>
        )}

        <CompleteInstallationVaoDialog
          open={pendingComplete !== null}
          vaoLabel={pendingComplete?.vaoLabel ?? ""}
          vaoSpec={pendingComplete?.vaoSpec}
          servicos={servicosPendentes}
          executados={pendingComplete?.servicosExecutados}
          onToggleServico={toggleServicoPendente}
          isSubmitting={isCompleting}
          onConfirm={handleConfirmComplete}
          onCancel={() => {
            if (!isCompleting) setPendingComplete(null);
          }}
        />
      </CardContent>
    </Card>
  );
}
