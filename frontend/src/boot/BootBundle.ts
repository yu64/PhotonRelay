import { strToU8, zipSync } from "fflate";
import type { Zippable } from "fflate";

// stage-1 の本体（photonrelay と relay.py）の zip を、client/ のファイルから作る。
// 受ける側では stage-0 がこの zip を受け取って展開し、SHA-256 を出す。
// 画面に出す値と見比べるので、同じファイルからはいつも同じ zip（同じ SHA-256）を作る。
// - zip に入れる日時は固定する。
// - 改行は LF にそろえる（チェックアウトの設定で CRLF になっても値が変わらないように）。
// - zip の中の順番は名前の順にする。

// zip の中のパス → ファイルの中身（文字）。
export type BootFiles = Readonly<Record<string, string>>;

// zip に入れる日時。zip（DOS の日時）で表せるいちばん前の日にする。
// 地方時で読むので、どのタイムゾーンでビルドしても同じ値になる。
const FIXED_MTIME = "1980-01-01T00:00:00";

// zip の圧縮の強さ。変えると SHA-256 も変わる。
const ZIP_LEVEL = 9;

// stage-1 の本体の zip を作る。
export function createBootBundle(files: BootFiles): Uint8Array<ArrayBuffer>
{
  const entries: Zippable = {};
  for(const name of Object.keys(files).sort())
  {
    entries[name] = strToU8(toLf(files[name]!));
  }
  return zipSync(entries, { level: ZIP_LEVEL, mtime: FIXED_MTIME });
}

// glob で読んだファイル（読んだパス → 中身）を、zip の中のパス（dir/ファイル名）に付け直す。
export function toBootFiles(dir: string, sources: Readonly<Record<string, string>>): BootFiles
{
  const files: Record<string, string> = {};
  for(const [source, text] of Object.entries(sources))
  {
    const fileName = source.slice(source.lastIndexOf("/") + 1);
    files[(dir === "" ? fileName : `${dir}/${fileName}`)] = text;
  }
  return files;
}

// 改行を LF にそろえる。
export function toLf(text: string): string
{
  return text.replace(/\r\n/g, "\n");
}

// client/ から読んだファイル。開発サーバーでは、client/ を直すとすぐ読み直す。
const PACKAGE_SOURCES = import.meta.glob<string>("@client/photonrelay/*.py", {
  query: "?raw",
  import: "default",
  eager: true,
});

const RELAY_SOURCES = import.meta.glob<string>("@client/boot/relay.py", {
  query: "?raw",
  import: "default",
  eager: true,
});

const STAGE0_SOURCES = import.meta.glob<string>("@client/boot/stage0.py", {
  query: "?raw",
  import: "default",
  eager: true,
});

// stage-0 で入れる stage-1 の本体の zip。
export const BOOT_BUNDLE = createBootBundle({
  ...toBootFiles("photonrelay", PACKAGE_SOURCES),
  ...toBootFiles("", RELAY_SOURCES),
});

// ダウンロードするときの名前。展開すると relay.py と photonrelay/ が出てくる。
export const BOOT_BUNDLE_NAME = "photonrelay.zip";

// 受ける側で手で打つ stage-0 のコード（client/boot/stage0.py）。行ごとに分けておく。
export const STAGE0_LINES: readonly string[] = toLf(Object.values(STAGE0_SOURCES)[0] ?? "")
  .replace(/\n$/, "")
  .split("\n");

// Python のファイルの先頭の宣言（PEP 723）のうち、ここで使う値。
export interface ScriptMetadata
{
  readonly requiresPython: string;
  readonly dependencies: readonly string[];
}

// 先頭の宣言（# /// script から # /// まで）から、Python の版とライブラリを読む。
// 宣言が無い、または読めない形なら止める（コマンドを作れないので）。
export function readScriptMetadata(source: string): ScriptMetadata
{
  const block = /^# \/\/\/ script\n([\s\S]*?)^# \/\/\/$/m.exec(toLf(source));
  if(block === null)
  {
    throw new Error("先頭の宣言（# /// script）が無い");
  }
  const toml = block[1]!.replace(/^# ?/gm, "");
  const requiresPython = /^requires-python\s*=\s*"([^"]*)"/m.exec(toml);
  // ライブラリ名に extras（"name[extra]"）が付くと ] を含むので、文字列の並びとして読む。
  const dependencies = /^dependencies\s*=\s*\[((?:\s*"[^"]*"\s*,?)*)\s*\]/m.exec(toml);
  if(requiresPython === null || dependencies === null)
  {
    throw new Error("先頭の宣言に requires-python か dependencies が無い");
  }
  return {
    requiresPython: requiresPython[1]!,
    dependencies: [...dependencies[1]!.matchAll(/"([^"]*)"/g)].map((match) => match[1]!),
  };
}

// relay.py の先頭の宣言。Python 版で使うライブラリは、ここに書いたものが正。
// 画面には、前提として要るライブラリとして、この一覧を出す。
export const RELAY_METADATA = readScriptMetadata(Object.values(RELAY_SOURCES)[0] ?? "");

// stage-1 を入れたあとに使うコマンド（relay.py の使い方）。
export const RELAY_COMMANDS: readonly string[] = [
  "uv run relay.py receive",
  "uv run relay.py send --in ファイル名",
];

// stage-0（boot.py として保存したもの）を動かすコマンド。ここで使うライブラリは relay.py の宣言に含まれる。
export const STAGE0_COMMAND = "uv run --with opencv-python --with zxing-cpp boot.py";
