import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { R2_BUCKET, r2 } from "@/storage/client";

export async function uploadTestObject(
  key: string,
  body: string,
  contentType = "text/plain",
): Promise<void> {
  await r2.send(
    new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, Body: body, ContentType: contentType }),
  );
}

export async function deleteTestObjects(keys: string[]): Promise<void> {
  await Promise.all(
    keys.map((key) => r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key })).catch(() => undefined)),
  );
}
