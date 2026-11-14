import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const args = [
  "render", "src/index.ts", "TripReel", "out/remote-reel.mp4",
  "--props", "remote-props.json", "--codec", "h264", "--concurrency", "2",
  "--browser-executable", "/run/current-system/sw/bin/google-chrome",
];
const started = performance.now();
const child = spawn("./node_modules/.bin/remotion", args, { stdio: ["ignore", "pipe", "pipe"] });
let tail = "";
for (const stream of [child.stdout, child.stderr]) {
  stream.on("data", (data) => { tail = (tail + data.toString()).slice(-6000); });
}

let peakTreeRssKiB = 0;
let peakTreePssKiB = 0;
let peakProcessCount = 0;
const sample = () => {
  try {
    const lines = execFileSync("ps", ["-eo", "pid=,ppid=,rss="], { encoding: "utf8" }).trim().split("\n");
    const processes = lines.map((line) => line.trim().split(/\s+/).map(Number));
    const descendants = new Set([child.pid]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const [pid, ppid] of processes) {
        if (descendants.has(ppid) && !descendants.has(pid)) {
          descendants.add(pid);
          changed = true;
        }
      }
    }
    const rss = processes.reduce((sum, [pid, , kib]) => sum + (descendants.has(pid) ? kib : 0), 0);
    const pss = [...descendants].reduce((sum, pid) => {
      try {
        const rollup = readFileSync(`/proc/${pid}/smaps_rollup`, "utf8");
        return sum + Number(rollup.match(/^Pss:\s+(\d+) kB/m)?.[1] ?? 0);
      } catch { return sum; }
    }, 0);
    peakTreePssKiB = Math.max(peakTreePssKiB, pss);
    if (rss > peakTreeRssKiB) {
      peakTreeRssKiB = rss;
      peakProcessCount = descendants.size;
    }
  } catch { /* The process may have exited between samples. */ }
};
sample();
const timer = setInterval(sample, 250);
child.on("close", (code) => {
  clearInterval(timer);
  console.log(tail.split("\n").filter((line) => line.includes("+                    out/remote-reel.mp4")).slice(-1).join("\n"));
  console.log(JSON.stringify({ exitCode: code, elapsedSeconds: +((performance.now() - started) / 1000).toFixed(2), peakTreeRssMiB: +(peakTreeRssKiB / 1024).toFixed(1), peakTreePssMiB: +(peakTreePssKiB / 1024).toFixed(1), processCountAtPeak: peakProcessCount }));
  process.exitCode = code ?? 1;
});
