import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import {
  BOOT_BUNDLE,
  PREPARE_COMMAND,
  RELAY_COMMANDS,
  RELAY_METADATA,
  STAGE0_COMMAND,
  STAGE0_LINES,
  createBootBundle,
  readScriptMetadata,
  toBootFiles,
} from "@/boot/BootBundle";

describe("createBootBundle", () => {
  it("同じファイルからは、いつも同じ zip を作る", () => {
    const files = { "relay.py": "print(1)\n", "photonrelay/a.py": "x = 1\n" };
    expect(createBootBundle(files)).toEqual(createBootBundle({ ...files }));
  });

  it("改行が CRLF でも、LF と同じ zip を作る", () => {
    const lf = createBootBundle({ "relay.py": "a\nb\n" });
    const crlf = createBootBundle({ "relay.py": "a\r\nb\r\n" });
    expect(crlf).toEqual(lf);
  });

  it("渡す順番が違っても、同じ zip を作る", () => {
    const first = createBootBundle({ "b.py": "b", "a.py": "a" });
    const second = createBootBundle({ "a.py": "a", "b.py": "b" });
    expect(first).toEqual(second);
  });

  it("展開すると、渡したファイルが LF で出てくる", () => {
    const zip = createBootBundle({ "photonrelay/a.py": "x = 1\r\n" });
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(["photonrelay/a.py"]);
    expect(strFromU8(files["photonrelay/a.py"]!)).toBe("x = 1\n");
  });
});

describe("toBootFiles", () => {
  it("読んだパスを、zip の中のパスに付け直す", () => {
    const files = toBootFiles("photonrelay", { "/client/photonrelay/a.py": "a" });
    expect(files).toEqual({ "photonrelay/a.py": "a" });
  });

  it("dir が空なら、ファイル名だけにする", () => {
    expect(toBootFiles("", { "/client/iso/relay.py": "r" })).toEqual({ "relay.py": "r" });
  });
});

describe("BOOT_BUNDLE", () => {
  it("client/ の relay.py と photonrelay パッケージが入っている", () => {
    const names = Object.keys(unzipSync(BOOT_BUNDLE));
    expect(names).toContain("relay.py");
    expect(names).toContain("photonrelay/__init__.py");
    expect(names).toContain("photonrelay/optical.py");
    const others = names.filter((name) => name !== "relay.py" && !name.startsWith("photonrelay/"));
    expect(others).toEqual([]);
  });
});

describe("STAGE0_LINES", () => {
  it("client/iso/stage0.py を行ごとに持つ", () => {
    expect(STAGE0_LINES[0]).toMatch(/^import base64/);
    expect(STAGE0_LINES.at(-1)).not.toBe("");
    expect(STAGE0_LINES.some((line) => line.includes("\r"))).toBe(false);
  });
});

describe("readScriptMetadata", () => {
  it("先頭の宣言（PEP 723）から、Python の版とライブラリを読む", () => {
    const source = [
      "# /// script",
      "# requires-python = \">=3.11\"",
      "# dependencies = [",
      "#   \"opencv-python\",",
      "#   \"qrcode[pil]\",",
      "# ]",
      "# ///",
      "print(1)",
    ].join("\n");
    expect(readScriptMetadata(source)).toEqual({
      requiresPython: ">=3.11",
      dependencies: ["opencv-python", "qrcode[pil]"],
    });
  });

  it("宣言が無ければ、止める", () => {
    expect(() => readScriptMetadata("print(1)\n")).toThrow();
  });
});

// 隔離PC のコマンド。ライブラリは隔離する前に PREPARE_COMMAND で uv のキャッシュに入れ、隔離後は --offline で動かす。
describe("隔離PC のコマンド", () => {
  it("relay.py の宣言を読めている", () => {
    expect(RELAY_METADATA.requiresPython).not.toBe("");
    expect(RELAY_METADATA.dependencies.length).toBeGreaterThan(0);
  });

  it("隔離前の準備で、relay.py の宣言のライブラリを全部入れる", () => {
    expect(toWithValues(PREPARE_COMMAND)).toEqual(RELAY_METADATA.dependencies);
    expect(PREPARE_COMMAND).toContain(`--python "${RELAY_METADATA.requiresPython}"`);
    expect(PREPARE_COMMAND).not.toContain("--offline");
  });

  it("stage-0 のライブラリは、隔離前の準備で入るものだけを使う", () => {
    const stage0 = toWithValues(STAGE0_COMMAND);
    expect(stage0.length).toBeGreaterThan(0);
    for(const dependency of stage0)
    {
      expect(RELAY_METADATA.dependencies).toContain(dependency);
    }
  });

  it("隔離後のコマンドは、ネットに問い合わせない", () => {
    for(const command of [STAGE0_COMMAND, ...RELAY_COMMANDS])
    {
      expect(command).toMatch(/^uv run --offline /);
    }
  });
});

// コマンドの --with に渡しているライブラリ（引用符は外す）。
function toWithValues(command: string): string[]
{
  return [...command.matchAll(/--with ("[^"]*"|\S+)/g)].map((match) => match[1]!.replace(/"/g, ""));
}
