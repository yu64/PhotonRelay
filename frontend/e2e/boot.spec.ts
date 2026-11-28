import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// Python版の手順の画面（/python/manual）が流す QR を撮り、本物の stage-0（client/iso/stage0.py）に
// 偽のカメラ（e2e/fake_camera.py）で読ませる。SHA-256 が画面と一致し、照合に y と答えると zip を展開して、
// relay.py が起動するかを見る。
// uv を使うので、uv が無ければ飛ばす。初回は uv がライブラリを入れるのでネットにつなぐ。

const run = promisify(execFile);

// 何周目まで撮るか。1周で撮り損ねたコマを、次の周で拾う。
const CAPTURE_LAPS = 3;

const hasUv = spawnSync("uv", ["--version"]).status === 0;

test("手順の画面の QR から、stage-0 が本体を戻して relay.py が起動する", async ({ page }) => {
  test.skip(!hasUv, "uv が無い");
  test.setTimeout(300_000);
  // 準備。
  const root = path.dirname(test.info().config.configFile ?? "");
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "photonrelay-boot-"));
  const frames = path.join(work, "frames");
  const pc = path.join(work, "iso-pc");
  await fs.mkdir(frames);
  await fs.mkdir(pc);
  await fs.copyFile(path.join(root, "..", "client", "iso", "stage0.py"), path.join(pc, "boot.py"));
  await page.goto("/#/python/manual");
  const expected = await readShownSha256(page);

  // 実行。
  await page.getByRole("button", { name: "送信を開始" }).click();
  const shots = await captureLaps(page);
  for(const [i, shot] of shots.entries())
  {
    await fs.writeFile(path.join(frames, `f${String(i).padStart(4, "0")}.png`), shot);
  }
  const env = { ...process.env, PYTHONIOENCODING: "utf-8" };
  const camera = path.join(root, "e2e", "fake_camera.py");
  const stage0Run = run(
    "uv",
    ["run", "--with", "opencv-python", "--with", "pyzbar", "python", camera, frames, "boot.py"],
    { cwd: pc, env }
  );
  stage0Run.child.stdin?.end("y\n");
  const stage0 = await stage0Run;
  const relay = await run("uv", ["run", "relay.py", "--help"], { cwd: pc, env });

  // 確認。
  expect(stage0.stdout.split(/\r?\n/)).toContain(expected);
  await expect(fs.access(path.join(pc, "photonrelay", "optical.py"))).resolves.toBeUndefined();
  expect(relay.stdout).toContain("receive");
  await fs.rm(work, { recursive: true, force: true });
});

// 手順3に出ている SHA-256（4文字ずつ区切って出しているのを、つなげて読む）。
async function readShownSha256(page: Page): Promise<string>
{
  const step = page.locator("section", { has: page.getByRole("heading", { name: /SHA-256/ }) });
  const hash = step.locator(".font-mono");
  await expect(hash).not.toContainText("計算中");
  const hex = (await hash.textContent() ?? "").replace(/[^0-9a-f]/g, "");
  expect(hex).toHaveLength(64);
  return hex;
}

// QR の欄を撮り続け、CAPTURE_LAPS 周目に入ったら止める。前と同じ絵は捨てる。
async function captureLaps(page: Page): Promise<Buffer[]>
{
  const stage = page.locator(".aspect-square").first();
  const done = page.getByText(`送信中　${CAPTURE_LAPS}周目`);
  const shots: Buffer[] = [];
  while(!(await done.isVisible()))
  {
    const shot = await stage.screenshot();
    if(!(shots.at(-1)?.equals(shot) ?? false))
    {
      shots.push(shot);
    }
  }
  return shots;
}
