import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { StorageProvider } from "./types";

type R2Config = {
  accountId: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  publicUrl: string;
};

function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: config.accessKey,
      secretAccessKey: config.secretKey,
    },
  });
}

export async function deleteR2ByPrefix(
  config: R2Config,
  prefix: string,
): Promise<void> {
  const client = createR2Client(config);
  const normalized = prefix.endsWith("/") ? prefix : `${prefix}/`;
  let continuationToken: string | undefined;

  do {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: config.bucket,
        Prefix: normalized,
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (listed.Contents ?? [])
      .map((item) => item.Key)
      .filter((key): key is string => Boolean(key));
    if (keys.length > 0) {
      await client.send(
        new DeleteObjectsCommand({
          Bucket: config.bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
    continuationToken = listed.IsTruncated
      ? listed.NextContinuationToken
      : undefined;
  } while (continuationToken);
}

export function createR2StorageProvider(config: R2Config): StorageProvider {
  const client = createR2Client(config);

  return {
    name: "r2",

    async putObject(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        }),
      );
      return `${config.publicUrl}/${key}`;
    },

    async deleteObject(url) {
      const key = extractR2Key(url, config.publicUrl);
      if (!key) return;
      try {
        await client.send(
          new DeleteObjectCommand({ Bucket: config.bucket, Key: key }),
        );
      } catch (err) {
        console.warn("[r2Storage.deleteObject]", key, err);
      }
    },
  };
}

function extractR2Key(url: string, publicBase: string): string | null {
  if (!url.startsWith(publicBase)) return null;
  const key = url.slice(publicBase.length).replace(/^\//, "");
  return key || null;
}
