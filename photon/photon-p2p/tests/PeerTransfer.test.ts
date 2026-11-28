import { describe, it, expect } from "vitest";
import { DataFormat } from "photon-core";
import type { PeerChannel, PeerChannelListener } from "photon-p2p/PeerChannel";
import { CHUNK_SIZE, MAX_PEER_BODY_SIZE, PeerTransfer } from "photon-p2p/PeerTransfer";
import type { PeerHello, PeerProgress, PeerTransferListener } from "photon-p2p/PeerTransfer";

// 2つの端をつないだ偽の通り道。送ったものは、相手の端に順番どおり届く。
class FakeChannel implements PeerChannel
{
  public other: FakeChannel | null = null;
  public readonly sent: Uint8Array[] = [];
  private listener: PeerChannelListener | null = null;
  private readonly queued: Uint8Array[] = [];
  private isClosed = false;

  public send(message: Uint8Array): Promise<void>
  {
    if(this.isClosed)
    {
      return Promise.reject(new Error("切れている"));
    }
    this.sent.push(message.slice());
    this.other?.receive(message.slice());
    return Promise.resolve();
  }

  public listen(listener: PeerChannelListener): void
  {
    this.listener = listener;
    for(const message of this.queued.splice(0))
    {
      listener.onMessage(message);
    }
  }

  public close(): void
  {
    this.markClosed();
    this.other?.markClosed();
  }

  // 相手を通さず、この端に直接届ける。
  public receive(message: Uint8Array): void
  {
    if(this.isClosed)
    {
      return;
    }
    if(this.listener == null)
    {
      this.queued.push(message);
      return;
    }
    this.listener.onMessage(message);
  }

  private markClosed(): void
  {
    if(this.isClosed)
    {
      return;
    }
    this.isClosed = true;
    this.listener?.onClose();
  }
}

function createPair(): [FakeChannel, FakeChannel]
{
  const a = new FakeChannel();
  const b = new FakeChannel();
  a.other = b;
  b.other = a;
  return [a, b];
}

// 届いたものを並べておく受け取り口。
function createRecorder()
{
  const hellos: PeerHello[] = [];
  const progresses: PeerProgress[] = [];
  const received: { dataType: string; body: Uint8Array }[] = [];
  const closes: (Error | null)[] = [];
  const listener: PeerTransferListener = {
    onHello: (hello) => hellos.push(hello),
    onReceiving: (progress) => progresses.push(progress),
    onReceive: (dataType, body) => received.push({ dataType, body }),
    onClose: (error) => closes.push(error),
  };
  return { hellos, progresses, received, closes, listener };
}

function message(kind: number, rest: Uint8Array | string): Uint8Array
{
  const bytes = (typeof rest === "string" ? new TextEncoder().encode(rest) : rest);
  return new Uint8Array([kind, ...bytes]);
}

function filled(length: number): Uint8Array<ArrayBuffer>
{
  return Uint8Array.from({ length }, (_, i) => (i * 7) & 0xff);
}

describe("PeerTransfer", () => {
  it("作るとすぐに名乗り、相手の名乗りを受け取る", () => {
    const [a, b] = createPair();
    const recordA = createRecorder();
    const recordB = createRecorder();

    new PeerTransfer(a, { name: "スマホ" }, recordA.listener);
    new PeerTransfer(b, { name: "PC" }, recordB.listener);

    expect(recordA.hellos).toEqual([{ name: "PC" }]);
    expect(recordB.hellos).toEqual([{ name: "スマホ" }]);
  });

  it("ファイルを断片に分けて送り、相手で同じ本体に戻る", async () => {
    const [a, b] = createPair();
    const record = createRecorder();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    new PeerTransfer(b, { name: "B" }, record.listener);
    const file = { name: "資料.bin", data: filled(CHUNK_SIZE * 2 + 5) };

    await sender.send(DataFormat.FILE, file, file.name);

    expect(record.received).toHaveLength(1);
    expect(record.received[0]?.dataType).toBe(DataFormat.FILE.type);
    expect(DataFormat.FILE.decode(record.received[0]!.body)).toEqual(file);
  });

  it("断片は CHUNK_SIZE ずつで、最後だけ短い", async () => {
    const [a, b] = createPair();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    new PeerTransfer(b, { name: "B" }, createRecorder().listener);
    const text = "x".repeat(CHUNK_SIZE + 10);

    await sender.send(DataFormat.TEXT, text, "テキスト");

    // 名乗り、始まり、断片2つ。
    const chunks = a.sent.filter((sent) => sent[0] === 0x03);
    expect(a.sent).toHaveLength(4);
    expect(chunks.map((chunk) => chunk.length - 1)).toEqual([CHUNK_SIZE, 10]);
  });

  it("送る側も受ける側も、進み具合を 0 から全部まで出す", async () => {
    const [a, b] = createPair();
    const record = createRecorder();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    new PeerTransfer(b, { name: "B" }, record.listener);
    const body = "y".repeat(CHUNK_SIZE * 2);
    const sending: PeerProgress[] = [];

    await sender.send(DataFormat.TEXT, body, "名前", (progress) => sending.push(progress));

    const total = CHUNK_SIZE * 2;
    const expected = [0, CHUNK_SIZE, total].map((done) => ({
      dataType: DataFormat.TEXT.type,
      label: "名前",
      done,
      total,
    }));
    expect(sending).toEqual(expected);
    expect(record.progresses).toEqual(expected);
  });

  it("空の本体も届く", async () => {
    const [a, b] = createPair();
    const record = createRecorder();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    new PeerTransfer(b, { name: "B" }, record.listener);

    await sender.send(DataFormat.TEXT, "", "空");

    expect(record.received.map((item) => item.body)).toEqual([new Uint8Array(0)]);
  });

  it("続けて送れば、送った順に1つずつ届く", async () => {
    const [a, b] = createPair();
    const record = createRecorder();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    new PeerTransfer(b, { name: "B" }, record.listener);

    await Promise.all([
      sender.send(DataFormat.TEXT, "1つ目".repeat(10_000), "1"),
      sender.send(DataFormat.TEXT, "2つ目", "2"),
    ]);

    const texts = record.received.map((item) => DataFormat.TEXT.decode(item.body));
    expect(texts).toEqual(["1つ目".repeat(10_000), "2つ目"]);
  });

  it("切れていれば send は失敗し、そのあとの send も試す", async () => {
    const [a] = createPair();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    a.close();

    await expect(sender.send(DataFormat.TEXT, "a", "a")).rejects.toThrow();
    await expect(sender.send(DataFormat.TEXT, "b", "b")).rejects.toThrow();
  });

  it("相手が切ったら、onClose に error 無しで1回だけ知らせる", () => {
    const [a, b] = createPair();
    const record = createRecorder();
    new PeerTransfer(a, { name: "A" }, record.listener);

    b.close();
    a.close();

    expect(record.closes).toEqual([null]);
  });

  it.each([
    ["知らない知らせ", message(0x7f, "")],
    ["空の知らせ", new Uint8Array(0)],
    ["始まりより前の断片", message(0x03, new Uint8Array([1, 2]))],
    ["形の違う名乗り", message(0x01, "{\"name\":1}")],
    ["JSON でない始まり", message(0x02, "{")],
    ["大きさが負の始まり", message(0x02, "{\"dataType\":\"t\",\"label\":\"l\",\"size\":-1}")],
    ["大きさが整数でない始まり", message(0x02, "{\"dataType\":\"t\",\"label\":\"l\",\"size\":1.5}")],
    [
      "上限を超える始まり",
      message(0x02, `{"dataType":"t","label":"l","size":${MAX_PEER_BODY_SIZE + 1}}`),
    ],
  ])("決まりに合わないもの（%s）が届いたら、error を付けて切る", (_, bad) => {
    const [a] = createPair();
    const record = createRecorder();
    new PeerTransfer(a, { name: "A" }, record.listener);

    a.receive(bad);

    expect(record.closes).toHaveLength(1);
    expect(record.closes[0]).toBeInstanceOf(Error);
    expect(record.received).toHaveLength(0);
  });

  it("宣言した大きさを超える断片が届いたら切る", () => {
    const [a] = createPair();
    const record = createRecorder();
    new PeerTransfer(a, { name: "A" }, record.listener);

    a.receive(message(0x02, "{\"dataType\":\"t\",\"label\":\"l\",\"size\":2}"));
    a.receive(message(0x03, new Uint8Array([1, 2, 3])));

    expect(record.closes[0]).toBeInstanceOf(Error);
    expect(record.received).toHaveLength(0);
  });

  it("受け取りきる前に次の始まりが来たら切る", () => {
    const [a] = createPair();
    const record = createRecorder();
    new PeerTransfer(a, { name: "A" }, record.listener);

    a.receive(message(0x02, "{\"dataType\":\"t\",\"label\":\"l\",\"size\":2}"));
    a.receive(message(0x02, "{\"dataType\":\"t\",\"label\":\"l\",\"size\":2}"));

    expect(record.closes[0]).toBeInstanceOf(Error);
  });

  it("listen より前に届いたものも受け取る", () => {
    const [a] = createPair();
    const record = createRecorder();
    a.receive(message(0x01, "{\"name\":\"先\"}"));

    new PeerTransfer(a, { name: "A" }, record.listener);

    expect(record.hellos).toEqual([{ name: "先" }]);
  });

  it("揃って onReceive を呼ぶときには、集めた断片を手放している", async () => {
    // 断片を持ったまま onReceive を呼ぶと、本体と断片の両方がメモリに残る。
    // 手放したかは外から見えないので、断片の写しを WeakRef で追い、GC で消えるかを見る。
    const gc = (globalThis as { gc?: () => void }).gc;
    expect(gc).toBeTypeOf("function");
    const [a] = createPair();
    const chunkRefs: WeakRef<Uint8Array>[] = [];
    let isFirstChunkReleased: boolean | null = null;
    new PeerTransfer(a, { name: "A" }, {
      ...createRecorder().listener,
      onReceive: () => {
        gc?.();
        isFirstChunkReleased = chunkRefs.every((ref) => ref.deref() == null);
      },
    });
    a.receive(message(0x02, `{"dataType":"t","label":"l","size":${CHUNK_SIZE * 2}}`));
    // 1つ目の断片を受け取るときの写しだけを追う。
    const originalSlice = Uint8Array.prototype.slice;
    Uint8Array.prototype.slice = function(this: Uint8Array, ...args: [number?, number?])
    {
      const copy = originalSlice.apply(this, args);
      chunkRefs.push(new WeakRef(copy));
      return copy;
    } as typeof originalSlice;
    try
    {
      a.receive(message(0x03, filled(CHUNK_SIZE)));
    }
    finally
    {
      // 自分で足した slice を消し、元の（継いだ）slice に戻す。
      Reflect.deleteProperty(Uint8Array.prototype, "slice");
    }
    // WeakRef を作った仕事の間は消えないので、次の仕事まで待つ。
    await new Promise((resolve) => setTimeout(resolve, 0));

    a.receive(message(0x03, filled(CHUNK_SIZE)));

    expect(chunkRefs).toHaveLength(1);
    expect(isFirstChunkReleased).toBe(true);
  });

  it("上限を超える本体は送らない", async () => {
    const [a] = createPair();
    const sender = new PeerTransfer(a, { name: "A" }, createRecorder().listener);
    const huge = {
      type: "t",
      envelope: DataFormat.TEXT.envelope,
      encode: () => new Uint8Array(MAX_PEER_BODY_SIZE + 1),
      decode: () => null,
    };

    await expect(sender.send(huge, null, "大")).rejects.toThrow("大きすぎて送れない");
    expect(a.sent).toHaveLength(1);
  });
});
