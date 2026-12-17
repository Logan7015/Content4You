import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Env } from "../env.js";

/** Thin wrapper over S3-compatible storage (RustFS locally, R2/S3 in prod). */
export function createStorage(env: Env) {
  const s3 = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  const Bucket = env.S3_BUCKET;

  return {
    /** URL the browser PUTs the file to. TODO(backend): switch to multipart for files over ~5 GB. */
    presignUpload: (key: string, contentType: string, expiresIn = 60 * 60) =>
      getSignedUrl(s3, new PutObjectCommand({ Bucket, Key: key, ContentType: contentType }), { expiresIn }),
    presignDownload: (key: string, expiresIn = 60 * 60, downloadName?: string) =>
      getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket,
          Key: key,
          ResponseContentDisposition: downloadName ? `attachment; filename="${downloadName}"` : undefined,
        }),
        { expiresIn },
      ),
    delete: (key: string) => s3.send(new DeleteObjectCommand({ Bucket, Key: key })),

    /**
     * Development helper: creates the bucket if missing and allows the web app
     * to PUT uploads directly. In production, configure the bucket once by hand.
     */
    async ensureBucket(allowedOrigin: string) {
      try {
        await s3.send(new HeadBucketCommand({ Bucket }));
      } catch {
        await s3.send(new CreateBucketCommand({ Bucket }));
      }
      await s3.send(
        new PutBucketCorsCommand({
          Bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [allowedOrigin],
                AllowedMethods: ["GET", "PUT", "HEAD"],
                AllowedHeaders: ["*"],
                ExposeHeaders: ["ETag"],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      );
    },
  };
}

export type Storage = ReturnType<typeof createStorage>;
