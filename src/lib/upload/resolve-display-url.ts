import type { FieldMeasurementDraft } from "@/lib/data/field";
import { getStorageConfig } from "./storage/config";

function toLocalUploadPath(key: string): string {
  return `/uploads/${key.replace(/\\/g, "/")}`;
}

export {
  shouldResolveUploadUrlClientSide,
  toBrowserDisplayUrl,
} from "./display-url-client";

/** Extrai a chave relativa (ex.: measurements/osId/drawings/file.webp) de URL persistida. */
export function storageKeyFromPersistedUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/uploads/")) {
    return trimmed.replace(/^\/uploads\//, "");
  }

  const { r2 } = getStorageConfig();
  if (r2 && trimmed.startsWith(`${r2.publicUrl}/`)) {
    return trimmed.slice(r2.publicUrl.length + 1) || null;
  }

  if (trimmed.startsWith("measurements/") || trimmed.startsWith("catalog/")) {
    return trimmed;
  }
  return null;
}

/** Resolve URL persistida para exibição no browser. */
export async function resolveUploadDisplayUrl(url: string): Promise<string> {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  if (
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("/uploads/") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://")
  ) {
    return trimmed;
  }

  if (trimmed.startsWith("uploads/")) {
    return `/${trimmed}`;
  }

  const storageKey = storageKeyFromPersistedUrl(trimmed);
  if (!storageKey) return trimmed;

  const config = getStorageConfig();
  if (config.primary === "r2" && config.r2) {
    return `${config.r2.publicUrl}/${storageKey}`;
  }
  return toLocalUploadPath(storageKey);
}

/** Normaliza a URL antes de gravar no banco. */
export function normalizePersistedUploadUrl(url: string): string {
  return url.trim();
}

export async function resolveFieldMeasurementDraftUrls(
  draft: FieldMeasurementDraft,
): Promise<FieldMeasurementDraft> {
  const photos = await Promise.all(
    (draft.photos ?? []).map((url) => resolveUploadDisplayUrl(url)),
  );

  const items = draft.items?.length
    ? await Promise.all(
        draft.items.map(async (item) => ({
          ...item,
          drawingUrl: item.drawingUrl
            ? await resolveUploadDisplayUrl(item.drawingUrl)
            : item.drawingUrl,
        })),
      )
    : draft.items;

  return {
    ...draft,
    photos,
    items,
  };
}
