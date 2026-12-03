import { deleteR2ByPrefix } from "./r2";
import { getStorageConfig } from "./config";

const PREFIXES = (osId: string) => [
  `measurements/${osId}`,
  `installation/${osId}`,
  `advance/${osId}`,
];

/** Remove objetos no R2 por prefixo da OS (fotos e desenhos; sem PDF). */
export async function purgeCloudStoragePrefixes(osId: string): Promise<void> {
  const config = getStorageConfig();
  if (!config.hasR2 || !config.r2) return;

  for (const prefix of PREFIXES(osId)) {
    try {
      await deleteR2ByPrefix(config.r2, prefix);
    } catch (error) {
      console.warn(
        "[purgeCloudStoragePrefixes]",
        prefix,
        error instanceof Error ? error.message : error,
      );
    }
  }
}
