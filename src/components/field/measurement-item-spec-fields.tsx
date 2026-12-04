"use client";

import { Trash2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MeasurementLookups } from "@/lib/data/lookup-types";
import { resolveLookupLabel } from "@/lib/data/lookup-types";
import {
  addVaoServico,
  formatVaoServicoLabel,
  removeVaoServico,
  setVaoServicoQuantidade,
} from "@/lib/measurement/vao-servicos";
import type { MeasurementLineItem } from "@/lib/workflow/schemas";
import { tipoCobraPorFolha, tipoTemFolhaAlta } from "@/lib/comissao/peca";

type ItemSpecValues = Pick<
  MeasurementLineItem,
  "idCor" | "idTipoVidro" | "idTipoEnvidracamento" | "servicos" | "folhas" | "alturaFolha"
>;

type MeasurementItemSpecFieldsProps = {
  lookups: MeasurementLookups;
  itemId: string;
  values: ItemSpecValues;
  onChange: (values: ItemSpecValues) => void;
  disabled?: boolean;
};

export function MeasurementItemSpecFields({
  lookups,
  itemId,
  values,
  onChange,
  disabled = false,
}: MeasurementItemSpecFieldsProps) {
  const servicos = values.servicos ?? [];
  const catalogo = lookups.servicosVao ?? [];
  const mostrarServicos = catalogo.length > 0 || servicos.length > 0;
  const tipo = lookups.tipoEnvidracamento.find(
    (option) => option.id === values.idTipoEnvidracamento,
  );
  const porFolha = tipoCobraPorFolha(tipo);
  const comAltura = tipoTemFolhaAlta(tipo);

  return (
    <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3">
      <div className="space-y-2">
        <Label htmlFor={`cor-${itemId}`}>Cor do perfil</Label>
        <Select
          id={`cor-${itemId}`}
          value={values.idCor ?? ""}
          disabled={disabled}
          className="h-12 text-base"
          onChange={(e) =>
            onChange({
              ...values,
              idCor: e.target.value || null,
            })
          }
        >
          <option value="">Selecione...</option>
          {lookups.cores.map((item) => (
            <option key={item.id} value={item.id}>
              {item.descricao}
            </option>
          ))}
        </Select>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`vidro-${itemId}`}>Vidro</Label>
        <Select
          id={`vidro-${itemId}`}
          value={values.idTipoVidro ?? ""}
          disabled={disabled}
          className="h-12 text-base"
          onChange={(e) =>
            onChange({
              ...values,
              idTipoVidro: e.target.value || null,
            })
          }
        >
          <option value="">Selecione...</option>
          {lookups.tipoVidro.map((item) => (
            <option key={item.id} value={item.id}>
              {item.descricao}
            </option>
          ))}
        </Select>
      </div>

      <div className="col-span-2 space-y-2 md:col-span-1">
        <Label htmlFor={`envidracamento-${itemId}`}>Tipo de envidraçamento</Label>
        <Select
          id={`envidracamento-${itemId}`}
          value={values.idTipoEnvidracamento ?? ""}
          disabled={disabled}
          className="h-12 text-base"
          onChange={(e) =>
            onChange({
              ...values,
              idTipoEnvidracamento: e.target.value || null,
            })
          }
        >
          <option value="">Selecione...</option>
          {lookups.tipoEnvidracamento.map((item) => (
            <option key={item.id} value={item.id}>
              {item.descricao}
            </option>
          ))}
        </Select>
      </div>

      {porFolha && (
        <div className="space-y-2">
          <Label htmlFor={`folhas-${itemId}`}>Folhas</Label>
          <Input
            id={`folhas-${itemId}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            required
            aria-invalid={!values.folhas}
            value={values.folhas ?? ""}
            disabled={disabled}
            className="h-12 text-base"
            onChange={(e) => {
              const folhas = Number(e.target.value);
              onChange({
                ...values,
                folhas: Number.isInteger(folhas) && folhas >= 1 ? Math.min(200, folhas) : undefined,
              });
            }}
          />
          {!values.folhas ? (
            <p className="text-sm text-destructive">Informe o número de folhas.</p>
          ) : null}
        </div>
      )}

      {comAltura && (
        <div className="space-y-2">
          <Label htmlFor={`altura-folha-${itemId}`}>Altura da folha</Label>
          <Select
            id={`altura-folha-${itemId}`}
            value={values.alturaFolha ?? "1700"}
            disabled={disabled}
            className="h-12 text-base"
            onChange={(e) =>
              onChange({
                ...values,
                alturaFolha: e.target.value === "2600" ? "2600" : "1700",
              })
            }
          >
            <option value="1700">1700</option>
            <option value="2600">2600</option>
          </Select>
        </div>
      )}

      {mostrarServicos && (
        <div className="col-span-2 space-y-2 md:col-span-3">
          <Label htmlFor={`servico-${itemId}`}>Serviços do vão</Label>
          {servicos.length > 0 && (
            <ul className="space-y-2">
              {servicos.map((servico) => (
                <li key={servico.servicoId} className="flex items-center gap-2">
                  <span className="flex h-12 min-w-0 flex-1 items-center rounded-md border bg-card px-3 text-base">
                    <span className="truncate">{servico.descricao}</span>
                  </span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    aria-label={`Quantidade de ${servico.descricao}`}
                    value={servico.quantidade}
                    disabled={disabled}
                    className="h-12 w-20 shrink-0 text-center text-base"
                    onChange={(e) => {
                      const quantidade = Number(e.target.value);
                      if (!Number.isInteger(quantidade) || quantidade < 1) return;
                      onChange({
                        ...values,
                        servicos: setVaoServicoQuantidade(
                          servicos,
                          servico.servicoId,
                          quantidade,
                        ),
                      });
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-12 w-12 shrink-0 text-destructive hover:text-destructive"
                    onClick={() =>
                      onChange({
                        ...values,
                        servicos: removeVaoServico(servicos, servico.servicoId),
                      })
                    }
                    disabled={disabled}
                    aria-label={`Remover ${servico.descricao}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {catalogo.length > 0 && (
            <Select
              id={`servico-${itemId}`}
              aria-label="Adicionar serviço"
              value=""
              disabled={disabled}
              className="h-12 text-base"
              onChange={(e) => {
                const option = catalogo.find((servico) => servico.id === e.target.value);
                if (!option) return;
                onChange({
                  ...values,
                  servicos: addVaoServico(servicos, option),
                });
              }}
            >
              <option value="">Adicionar serviço</option>
              {catalogo.map((servico) => (
                <option key={servico.id} value={servico.id}>
                  {servico.descricao}
                </option>
              ))}
            </Select>
          )}
        </div>
      )}
    </div>
  );
}

export function MeasurementItemSpecSummary({
  item,
  lookups,
  variant = "badges",
}: {
  item: MeasurementLineItem;
  lookups?: MeasurementLookups;
  variant?: "badges" | "dl";
}) {
  if (!lookups) return null;

  const cor = resolveLookupLabel(lookups.cores, item.idCor ?? null);
  const vidro = resolveLookupLabel(lookups.tipoVidro, item.idTipoVidro ?? null);
  const envidracamento = resolveLookupLabel(
    lookups.tipoEnvidracamento,
    item.idTipoEnvidracamento ?? null,
  );
  const servicos = item.servicos ?? [];

  if (!cor && !vidro && !envidracamento && servicos.length === 0) return null;

  if (variant === "badges") {
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {cor && (
          <Badge variant="outline" className="text-[12px]">
            Cor: {cor}
          </Badge>
        )}
        {vidro && (
          <Badge variant="outline" className="text-[12px]">
            Vidro: {vidro}
          </Badge>
        )}
        {envidracamento && (
          <Badge variant="outline" className="text-[12px]">
            Envidraçamento: {envidracamento}
          </Badge>
        )}
        {servicos.map((servico) => (
          <Badge key={servico.servicoId} variant="outline" className="text-[12px]">
            {formatVaoServicoLabel(servico)}
          </Badge>
        ))}
      </div>
    );
  }

  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
      {cor && (
        <div>
          <dt className="text-xs text-muted-foreground">Cor do perfil</dt>
          <dd className="mt-0.5 text-sm font-medium">{cor}</dd>
        </div>
      )}
      {vidro && (
        <div>
          <dt className="text-xs text-muted-foreground">Vidro</dt>
          <dd className="mt-0.5 text-sm font-medium">{vidro}</dd>
        </div>
      )}
      {envidracamento && (
        <div>
          <dt className="text-xs text-muted-foreground">Tipo de envidraçamento</dt>
          <dd className="mt-0.5 text-sm font-medium">{envidracamento}</dd>
        </div>
      )}
      {servicos.length > 0 && (
        <div>
          <dt className="text-xs text-muted-foreground">Serviços</dt>
          <dd className="mt-0.5 text-sm font-medium">
            {servicos.map((servico) => formatVaoServicoLabel(servico)).join(", ")}
          </dd>
        </div>
      )}
    </dl>
  );
}
