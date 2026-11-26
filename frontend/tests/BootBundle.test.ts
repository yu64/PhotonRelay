import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { BOOT_BUNDLE, STAGE0_LINES, createBootBundle, toBootFiles } from "@/boot/BootBundle";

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
    expect(STAGE0_LINES[0]).toMatch(/^# PhotonRelay stage-0/);
    expect(STAGE0_LINES.at(-1)).not.toBe("");
    expect(STAGE0_LINES.some((line) => line.includes("\r"))).toBe(false);
  });
});
