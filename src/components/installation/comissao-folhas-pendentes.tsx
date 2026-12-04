"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { informarFolhasVaoAction } from "@/actions/comissao-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDiaCurto, hrefComDia } from "@/lib/comissao/datas";
import type { VaoSemFolhas } from "@/lib/data/comissao-folhas";
import { formatReais } from "@/lib/servicos/form";
import type { AlturaFolha } from "@/lib/workflow/schemas";

function LinhaVao({ vao }: { vao: VaoSemFolhas }) {
  const router = useRouter();
  const [folhas, setFolhas] = useState("");
  const [altura, setAltura] = useState<AlturaFolha | "">("");
  const [pending, setPending] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const quantidade = Number(folhas);
  const quantidadeOk = Number.isInteger(quantidade) && quantidade >= 1 && quantidade <= 200;
  const valorFolha = !vao.temFolhaAlta
    ? vao.valorFolha
    : altura === "2600"
      ? vao.valorFolhaAlta
      : altura === "1700"
        ? vao.valorFolha
        : null;
  const bloqueado = Boolean(vao.conclusao?.diaAprovado);
  const completo = quantidadeOk && (!vao.temFolhaAlta || altura !== "");
  const nome = `${vao.os}, vão ${vao.vao}`;

  async function salvar() {
    setPending(true);
    setErro(null);
    const result = await informarFolhasVaoAction({
      osId: vao.osId,
      itemId: vao.itemId,
      folhas: quantidade,
      alturaFolha: altura || undefined,
    });
    setPending(false);
    if (!result.success) {
      setErro(result.message);
      return;
    }
    router.refresh();
  }

  return (
    <li className="space-y-2 rounded-md border p-3">
      <div>
        <p className="text-base font-medium leading-snug">
          {[vao.os, vao.cliente].filter(Boolean).join(" · ")}
        </p>
        <p className="text-sm text-muted-foreground">
          Vão {vao.vao} · {vao.tipo} · {vao.largura} × {vao.altura} mm
        </p>
        {vao.conclusao ? (
          <p className="text-sm text-warning-foreground">
            Concluído em{" "}
            <Link
              className="underline"
              href={hrefComDia(
                "/installation/comissao",
                vao.conclusao.dia,
                vao.conclusao.installerId,
              )}
            >
              {formatDiaCurto(vao.conclusao.dia)}
            </Link>
            {bloqueado ? " · dia já aprovado: reabra para informar" : ""}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={`Folhas de ${nome}`}
          type="number"
          inputMode="numeric"
          min={1}
          max={200}
          placeholder="Folhas"
          className="h-12 w-28 text-base"
          value={folhas}
          disabled={pending || bloqueado}
          onChange={(event) => setFolhas(event.target.value)}
        />
        {vao.temFolhaAlta ? (
          <Select
            aria-label={`Altura da folha de ${nome}`}
            className="h-12 w-40"
            value={altura}
            disabled={pending || bloqueado}
            onChange={(event) => setAltura(event.target.value as AlturaFolha | "")}
          >
            <option value="">Altura…</option>
            <option value="1700">1700</option>
            <option value="2600">2600</option>
          </Select>
        ) : null}
        <Button
          type="button"
          className="h-12"
          disabled={pending || bloqueado || !completo}
          onClick={salvar}
        >
          Salvar
        </Button>
      </div>

      {completo && valorFolha ? (
        <p className="text-sm text-muted-foreground tabular-nums">
          {quantidade} × {formatReais(valorFolha)} ={" "}
          {formatReais(quantidade * Number(valorFolha))}
        </p>
      ) : null}
      {erro ? <p className="text-base text-destructive">{erro}</p> : null}
    </li>
  );
}

/** Vãos medidos antes de a medição pedir as folhas. Só o admin preenche. */
export function ComissaoFolhasPendentes({ vaos }: { vaos: VaoSemFolhas[] }) {
  if (vaos.length === 0) return null;

  return (
    <details className="rounded-lg border border-warning-border bg-warning-muted p-4">
      <summary className="cursor-pointer text-base font-medium">
        Vãos sem número de folhas ({vaos.length})
      </summary>
      <p className="mt-2 text-sm text-muted-foreground">
        Sem as folhas, a peça fica fora ou errada na comissão. Confira antes de salvar: depois não dá
        para corrigir por aqui.
      </p>
      <ul className="mt-3 grid grid-cols-1 gap-2 lg:grid-cols-2">
        {vaos.map((vao) => (
          <LinhaVao key={`${vao.osId}-${vao.itemId}`} vao={vao} />
        ))}
      </ul>
    </details>
  );
}
