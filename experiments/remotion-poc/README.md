# TripSend Remotion proof of concept

Standalone 15-second vertical reel: five photos, one video, 1080×1920 at 30 fps.
This folder is outside the app workspaces. Sample media and rendered output are ignored.

Run `bun install`, `bun run typecheck`, then `bun run render` from this folder.
Remotion normally manages its own Chrome Headless Shell. On this laptop, its
download stalled, so the measured runs used installed Chrome via
`--browser-executable /run/current-system/sw/bin/google-chrome`.
The included audio is a generated guide tone, not music.

To repeat the R2 check while the local API credentials are configured, run
`bun --env-file=../../apps/api/.env scripts/prepare-remote.mjs`, then
`bunx remotion render src/index.ts TripReel out/remote-reel.mp4 --props remote-props.json`.
The props file contains live signed URLs and is ignored by Git; regenerate it
when the one-hour URLs expire. Add the local `--browser-executable` option above
if Remotion cannot download its bundled browser.
Use `bun run studio` to inspect the composition interactively.

The first render answers whether Remotion can process mixed local media and what
time and memory it takes on this laptop. A later run with short-lived R2 URLs
should separately test remote access, expiration, and rotation with actual trip media.

## Local result (12 November 2026)

Five local landscape wallpapers and one local 480p H.264 sample video rendered
successfully to a 15.019-second, 1080×1920, 30 fps H.264/AAC MP4 (19,621,353
bytes). The final run took 44.86 seconds at concurrency 2. GNU time reported
838,852 KiB maximum resident size for its measured command; this is not an
aggregate RAM measurement of every Chrome and FFmpeg child. No R2 URL or phone
rotation test has run yet. The sample video has wide black content, so the final
segment is visually sparse despite filling the vertical frame.

## Cross-fade and remote media follow-up

Photo sequences now overlap by 12 frames. The incoming photo fades over an
opaque outgoing photo, so there is no fade through the black background. The
video now starts at frame 315 and fades over photo five through frame 327; it
fills the remaining 135 frames, preserving the 15-second total. DejaVu Sans Bold
is bundled, and the composition waits for that exact font face to load before
rendering. A single-frame render passed this check and showed bold lettering.

The local Postgres service was unavailable, so `scripts/prepare-remote.mjs`
listed originals from the configured R2 bucket and wrote one photo and one video
presigned URL to ignored `remote-props.json`. Both URLs returned HTTP 206 for
range GETs. Rendering with `--props remote-props.json` completed successfully:
15.019 seconds, 34,020,545 bytes, 70.46 seconds wall time at concurrency 2.
The measured command's peak resident size was 728,392 KiB, again excluding
aggregate child-process memory. At frames 74–76, luminance stayed about 66;
the old transition had been black there. This confirms the R2 URL render path,
but the URLs expire after one hour. A rotated phone original has not yet been
identified or tested, so orientation remains open.

After the font and video fade fixes, a remote render took 70.41 seconds.
Luminance across frames 313–329 moved gradually from about 66 to 135. A process
tree sampler measured peak summed RSS of 4,408 MiB on that run. Summed RSS
double-counts shared pages, so a second run sampled proportional set size (PSS):
3,338 MiB peak PSS across the Remotion, Chrome, and FFmpeg tree, with 13
processes at the peak RSS sample. This is a laptop measurement, not a server
capacity guarantee. It confirms this render workload needs substantially more
memory than the current small API instance.

`scripts/prepare-remote.mjs` now paginates the bucket listing and accepts
`--key trips/.../original.jpg` or `--key trips/.../original.mp4` to target a
specific object. It also accepts `--photo-key` and `--video-key` explicitly.
