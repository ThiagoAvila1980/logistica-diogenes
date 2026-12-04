"use client";

import { BadgeCheck, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type CompleteInstallationVaoDialogProps = {
  open: boolean;
  vaoLabel: string;
  vaoSpec?: string;
  /** Serviços do vão para o instalador confirmar o que executou. */
  servicos?: { servicoId: string; label: string }[];
  executados?: readonly string[];
  onToggleServico?: (servicoId: string) => void;
  isSubmitting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function CompleteInstallationVaoDialog({
  open,
  vaoLabel,
  vaoSpec,
  servicos = [],
  executados = [],
  onToggleServico,
  isSubmitting,
  onConfirm,
  onCancel,
}: CompleteInstallationVaoDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSubmitting) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirmar conclusão do vão</DialogTitle>
          <DialogDescription>
            Todas as fases foram registradas. Confirme para enviar este vão para
            concluídos.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          <p className="font-semibold">{vaoLabel}</p>
          {vaoSpec ? (
            <p className="mt-0.5 text-muted-foreground">{vaoSpec}</p>
          ) : null}
        </div>

        {servicos.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Serviços executados</p>
            <p className="text-sm text-muted-foreground">
              Desmarque o que não foi feito. Só o marcado entra na comissão.
            </p>
            {servicos.map((servico) => {
              const feito = executados.includes(servico.servicoId);
              return (
                <button
                  key={servico.servicoId}
                  type="button"
                  role="checkbox"
                  aria-checked={feito}
                  disabled={isSubmitting}
                  onClick={() => onToggleServico?.(servico.servicoId)}
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 rounded-md border px-4 py-2 text-left text-base",
                    feito ? "border-success/40 bg-success/5" : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                      feito && "border-success bg-success text-white",
                    )}
                  >
                    {feito ? <Check className="h-4 w-4" /> : null}
                  </span>
                  <span className="min-w-0 leading-snug">{servico.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={onConfirm} disabled={isSubmitting}>
            <BadgeCheck className="mr-2 h-4 w-4" />
            {isSubmitting ? "Confirmando…" : "Concluir vão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
