"use client";

import { useActionState, useCallback, useState } from "react";
import { useRunOnceOnActionSuccess } from "@/hooks/use-run-once-on-action-success";
import { Loader2, Pencil, Plus } from "lucide-react";
import type { AdminActionResult } from "@/actions/vehicle-actions";
import type { LookupAdminRow } from "@/lib/data/lookup-admin-db";
import { DeleteRecordDialog } from "@/components/admin/delete-record-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CatalogImageUpload } from "@/components/ui/catalog-image-upload";
import { ResolvedImage } from "@/components/ui/resolved-image";
import { Select } from "@/components/ui/select";
import { formatReais, reaisInputValue } from "@/lib/servicos/form";

type TipoEnvidracamentoAdminPanelProps = {
  items: LookupAdminRow[];
  saveAction: (
    prev: AdminActionResult | null,
    formData: FormData,
  ) => Promise<AdminActionResult>;
  deleteAction: (id: string) => Promise<AdminActionResult>;
};

function CommissionFields({
  idPrefix,
  pending,
  item,
}: {
  idPrefix: string;
  pending: boolean;
  item?: LookupAdminRow;
}) {
  const [cobranca, setCobranca] = useState<"peca" | "folha">(item?.cobranca ?? "peca");
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-cobranca`}>Cobrança</Label>
        <Select
          id={`${idPrefix}-cobranca`}
          name="cobranca"
          value={cobranca}
          onChange={(event) => setCobranca(event.target.value === "folha" ? "folha" : "peca")}
          disabled={pending}
        >
          <option value="peca">Por peça (vão)</option>
          <option value="folha">Por folha</option>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-valor`}>
          {cobranca === "folha" ? "Valor por folha (R$)" : "Valor por peça (R$)"}
        </Label>
        <Input
          id={`${idPrefix}-valor`}
          name="valorPeca"
          inputMode="decimal"
          defaultValue={reaisInputValue(item?.valorPeca)}
          placeholder="26,00"
          disabled={pending}
        />
      </div>
      {cobranca === "folha" ? (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-valorFolhaAlta`}>Valor da folha alta, 2600 (R$)</Label>
          <Input
            id={`${idPrefix}-valorFolhaAlta`}
            name="valorFolhaAlta"
            inputMode="decimal"
            defaultValue={reaisInputValue(item?.valorFolhaAlta)}
            placeholder="Vazio se não tem altura"
            disabled={pending}
          />
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-tempo`}>Tempo</Label>
        <Input
          id={`${idPrefix}-tempo`}
          name="tempo"
          defaultValue={item?.tempo ?? ""}
          placeholder="2 h"
          disabled={pending}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-metaQuantidade`}>
          {cobranca === "folha" ? "Meta (folhas)" : "Meta (quantidade)"}
        </Label>
        <div className="flex gap-2">
          <Input
            id={`${idPrefix}-metaQuantidade`}
            name="metaQuantidade"
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            defaultValue={item?.metaQuantidade ?? ""}
            placeholder="4"
            className="w-24"
            disabled={pending}
          />
          <Select
            aria-label="Janela da meta"
            name="metaPor"
            defaultValue={item?.metaPor ?? "dia"}
            disabled={pending}
          >
            <option value="dia">por dia</option>
            <option value="periodo">por período (manhã/tarde)</option>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-bonus`}>Bônus (R$)</Label>
        <Input
          id={`${idPrefix}-bonus`}
          name="bonus"
          inputMode="decimal"
          defaultValue={reaisInputValue(item?.bonus)}
          placeholder="5,00"
          disabled={pending}
        />
      </div>
    </>
  );
}

function commissionSummary(item: LookupAdminRow): string {
  const parts = [
    item.valorPeca
      ? `${formatReais(item.valorPeca)}${item.cobranca === "folha" ? " por folha" : ""}`
      : null,
    item.cobranca === "folha" && item.valorFolhaAlta
      ? `${formatReais(item.valorFolhaAlta)} na folha 2600`
      : null,
    item.tempo,
    item.meta,
    item.bonus ? `bônus ${formatReais(item.bonus)}` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function TipoEnvidracamentoAdminPanel({
  items,
  saveAction,
  deleteAction,
}: TipoEnvidracamentoAdminPanelProps) {
  const [createState, createAction, createPending] = useActionState<
    AdminActionResult | null,
    FormData
  >(saveAction, null);
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<LookupAdminRow | null>(null);
  const [editState, editAction, editPending] = useActionState<
    AdminActionResult | null,
    FormData
  >(saveAction, null);
  const [createFormKey, setCreateFormKey] = useState(0);
  const [editFormKey, setEditFormKey] = useState(0);

  const onCreateSuccess = useCallback(() => {
    setCreateFormKey((key) => key + 1);
  }, []);

  const onEditSuccess = useCallback(() => {
    setEditOpen(false);
    setEditFormKey((key) => key + 1);
  }, []);

  useRunOnceOnActionSuccess(createState, onCreateSuccess);
  useRunOnceOnActionSuccess(editState, onEditSuccess);

  function openEdit(item: LookupAdminRow) {
    setEditing(item);
    setEditFormKey((key) => key + 1);
    setEditOpen(true);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            Novo registro
          </CardTitle>
          <CardDescription>
            Informe a descrição, a dificuldade, a comissão da peça e, se desejar,
            envie uma imagem de referência do sistema.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {createState?.success === false && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Erro</AlertTitle>
              <AlertDescription>{createState.message}</AlertDescription>
            </Alert>
          )}
          {createState?.success && (
            <Alert variant="success" className="mb-4">
              <AlertDescription>{createState.message}</AlertDescription>
            </Alert>
          )}
          <form
            key={createFormKey}
            action={createAction}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="new-descricao">Descrição</Label>
              <Input
                id="new-descricao"
                name="descricao"
                placeholder="Ex: Correr, Pivotante, Fixo"
                required
                disabled={createPending}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="new-dificuldade">Dificuldade</Label>
              <Input
                id="new-dificuldade"
                name="dificuldade"
                type="number"
                min={1}
                max={99}
                defaultValue={1}
                required
                disabled={createPending}
              />
              <p className="text-xs text-muted-foreground">
                Multiplicador de pontuação por vão (ex.: box=1, sacada=3).
              </p>
            </div>
            <CommissionFields idPrefix="new" pending={createPending} />
            <div className="sm:col-span-2">
              <CatalogImageUpload disabled={createPending} />
            </div>
            <Button type="submit" disabled={createPending} className="w-full sm:w-auto">
              {createPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              Cadastrar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Tipos cadastrados ({items.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum registro cadastrado.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-4 rounded-lg border bg-muted/60 p-4"
              >
                {item.imagemUrl ? (
                  <ResolvedImage
                    src={item.imagemUrl}
                    alt=""
                    className="h-16 w-16 shrink-0 rounded-md border object-cover"
                  />
                ) : (
                  <div
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-dashed bg-muted/30 text-xs text-muted-foreground"
                    aria-hidden
                  >
                    Sem foto
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.descricao}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      Dificuldade {item.dificuldade ?? 1}
                    </Badge>
                    {item.usageCount > 0 && (
                      <Badge variant="outline">
                        Em uso em {item.usageCount} medição(ões)
                      </Badge>
                    )}
                  </div>
                  {commissionSummary(item) ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {commissionSummary(item)}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(item)}
                  >
                    <Pencil className="h-4 w-4" />
                    Editar
                  </Button>
                  <DeleteRecordDialog
                    recordName={item.descricao}
                    entityLabel="tipo de envidraçamento"
                    description="Esta ação é permanente. O tipo de envidraçamento será removido do catálogo, incluindo a imagem de referência."
                    disabled={item.usageCount > 0}
                    onConfirm={() => deleteAction(item.id)}
                  />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar registro</DialogTitle>
          </DialogHeader>
          {editing && (
            <>
              {editState?.success === false && (
                <Alert variant="destructive">
                  <AlertDescription>{editState.message}</AlertDescription>
                </Alert>
              )}
              <form
                key={`${editing.id}-${editFormKey}`}
                action={editAction}
                className="grid gap-4 sm:grid-cols-2"
              >
                <input type="hidden" name="id" value={editing.id} />
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="edit-descricao">Descrição</Label>
                  <Input
                    id="edit-descricao"
                    name="descricao"
                    defaultValue={editing.descricao}
                    required
                    disabled={editPending}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="edit-dificuldade">Dificuldade</Label>
                  <Input
                    id="edit-dificuldade"
                    name="dificuldade"
                    type="number"
                    min={1}
                    max={99}
                    defaultValue={editing.dificuldade ?? 1}
                    required
                    disabled={editPending}
                  />
                  <p className="text-xs text-muted-foreground">
                    Multiplicador de pontuação por vão (ex.: box=1, sacada=3).
                  </p>
                </div>
                <CommissionFields
                  idPrefix="edit"
                  pending={editPending}
                  item={editing}
                />
                <div className="sm:col-span-2">
                  <CatalogImageUpload
                    existingUrl={editing.imagemUrl}
                    disabled={editPending}
                  />
                </div>
                <Button type="submit" disabled={editPending} className="w-full sm:col-span-2">
                  {editPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Salvar
                </Button>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
