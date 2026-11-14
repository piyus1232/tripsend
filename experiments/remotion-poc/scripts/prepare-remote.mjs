import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const requireFromApi = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
const { GetObjectCommand, ListObjectsV2Command, S3Client } = requireFromApi("@aws-sdk/client-s3");
const { getSignedUrl } = requireFromApi("@aws-sdk/s3-request-presigner");
const selected = { photo: null, video: null };
for (let i = 2; i < process.argv.length; i += 2) {
  const flag = process.argv[i];
  const key = process.argv[i + 1];
  if (!key || !key.startsWith("trips/") || key.includes("/derived/")) {
    throw new Error("Expected an original R2 object key beginning with trips/");
  }
  if (flag === "--photo-key" || (flag === "--key" && /\.(jpe?g|png|webp)$/i.test(key))) {
    selected.photo = key;
  } else if (flag === "--video-key" || (flag === "--key" && /\.(mp4|mov)$/i.test(key))) {
    selected.video = key;
  } else {
    throw new Error("Use --key, --photo-key, or --video-key with a supported original file");
  }
}
const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

try {
  let cursor;
  while ((!selected.photo || !selected.video)) {
    const listed = await r2.send(new ListObjectsV2Command({
      Bucket: process.env.R2_BUCKET_NAME,
      Prefix: "trips/",
      MaxKeys: 1000,
      ContinuationToken: cursor,
    }));
    const keys = (listed.Contents ?? []).map((item) => item.Key).filter((key) => key && !key.includes("/derived/"));
    selected.photo ??= keys.find((key) => /\.(jpe?g|png|webp)$/i.test(key));
    selected.video ??= keys.find((key) => /\.(mp4|mov)$/i.test(key));
    cursor = listed.NextContinuationToken;
    if (!cursor) break;
  }
  const { photo, video } = selected;
  if (!photo || !video) throw new Error("Need one photo and video object in the first R2 listing page");

  const sign = (key) => getSignedUrl(
    r2,
    new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: key }),
    { expiresIn: 3600 },
  );
  const [remotePhotoUrl, remoteVideoUrl] = await Promise.all([
    sign(photo),
    sign(video),
  ]);
  const [photoResponse, videoResponse] = await Promise.all([
    fetch(remotePhotoUrl, { headers: { Range: "bytes=0-1" } }),
    fetch(remoteVideoUrl, { headers: { Range: "bytes=0-1" } }),
  ]);
  await Promise.all([photoResponse.body?.cancel(), videoResponse.body?.cancel()]);
  if (!photoResponse.ok || !videoResponse.ok) {
    throw new Error(`R2 GET failed: photo ${photoResponse.status}, video ${videoResponse.status}`);
  }
  await writeFile("remote-props.json", JSON.stringify({ remotePhotoUrl, remoteVideoUrl }));
  console.log(`Prepared one real R2 photo and video; GET ${photoResponse.status}/${videoResponse.status}. URLs saved to ignored remote-props.json.`);
} finally {
  r2.destroy();
}
