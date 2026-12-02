import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DeleteObjectsCommand } from "@aws-sdk/client-s3";
const keys = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"];
export const storageConfigured = () => keys.every((key) => Boolean(process.env[key]));
let instance: S3Client | undefined;
function client() {
  return instance ??= new S3Client({
    endpoint: process.env.S3_ENDPOINT, region: process.env.S3_REGION, forcePathStyle: true, maxAttempts: 2,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });
}
export async function putObject(key: string, blob: Blob, abortSignal?: AbortSignal) {
  await client().send(new PutObjectCommand({
    Bucket: process.env.S3_BUCKET, Key: key, Body: new Uint8Array(await blob.arrayBuffer()),
    ContentType: "application/octet-stream",
  }), { abortSignal });
}
export async function getObject(key: string) {
  const result = await client().send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
  if (!result.Body) throw new Error("Missing object");
  return new Blob([new Uint8Array(await result.Body.transformToByteArray())], { type: "application/octet-stream" });
}

export async function removeProjectObjects(objectKeys: string[]) {
  if (objectKeys.length && !storageConfigured()) return objectKeys.length;
  let remaining = 0;
  for (let offset=0; offset<objectKeys.length; offset+=1000) {
    let batch = objectKeys.slice(offset,offset+1000);
    for (let attempt=0; attempt<2 && batch.length; attempt++) {
      try {
        const response = await client().send(new DeleteObjectsCommand({
          Bucket:process.env.S3_BUCKET, Delete:{ Objects:batch.map(Key=>({Key})),Quiet:true },
        }),{abortSignal:AbortSignal.timeout(10_000)});
        const errors = response.Errors ?? [];
        if (errors.every(({Key})=>Key)) batch = errors.map(({Key})=>Key!);
      } catch { /* Retry the batch once. */ }
    }
    remaining += batch.length;
  }
  return remaining;
}

