import type { DataFormat } from "photon-core";
import type { PeerChannel } from "photon-p2p/PeerChannel";

// つないだ直後に、互いに送る名乗り。
export interface PeerHello
{
  // 画面に出す相手の呼び名（「スマホ」「PC」など）。
  readonly name: string;
}

// 送り受けの進み具合。
export interface PeerProgress
{
  readonly dataType: string;
  // 画面に出す名前（ファイル名など）。
  readonly label: string;
  // 送った、または受け取ったバイト数。
  readonly done: number;
  readonly total: number;
}

export interface PeerTransferListener
{
  onHello(hello: PeerHello): void;
  // 受け取りの途中。始まったときと、断片が届くたびに呼ぶ。
  onReceiving(progress: PeerProgress): void;
  // 本体が揃った。どの形式で戻すかは、受け取る側が dataType で選ぶ。
  onReceive(dataType: string, body: Uint8Array<ArrayBuffer>): void;
  // 切れた。決まりに合わないものが届いて、こちらから切ったときは error がある。
  onClose(error: Error | null): void;
}

// 1回に送る本体の断片の大きさ。
// ブラウザによって1つで送れる大きさが違うので、どこでも通る小ささにする。
export const CHUNK_SIZE = 16 * 1024;

// 受け取る本体の上限。全部をメモリに置くので、細工した宣言で巨大な入れ物を作らされないよう決めておく。
export const MAX_PEER_BODY_SIZE = 512 * 1024 * 1024;

// 1つ目のバイトで、何の知らせかを表す。
const KIND = {
  // 名乗り。続きは PeerHello の JSON。
  HELLO: 0x01,
  // 本体の始まり。続きは StartMessage の JSON。
  START: 0x02,
  // 本体の断片。続きはそのままのバイト列。
  CHUNK: 0x03,
} as const;

interface StartMessage
{
  readonly dataType: string;
  readonly label: string;
  readonly size: number;
}

// 受け取りかけの本体。
interface Receiving
{
  readonly start: StartMessage;
  readonly chunks: Uint8Array[];
  done: number;
}

// PeerChannel の上で、DataFormat の値を送り受けする決まり。
// 本体は START（種類・名前・大きさ）に続けて、CHUNK_SIZE ずつの断片で送る。
// 通り道が順番どおり欠けずに運ぶので、番号や検査の値は付けない。
// 2次元コードと違い、送り始めたら最後まで届くか切れるかのどちらかなので、封筒は使わない。
// 送るのは1つずつ。続けて send を呼べば、前のものを送り終えてから送る。
export class PeerTransfer
{
  private readonly channel: PeerChannel;
  private readonly listener: PeerTransferListener;
  private sending: Promise<void> = Promise.resolve();
  private receiving: Receiving | null = null;
  private isClosed = false;

  // 作るとすぐに名乗る。
  public constructor(channel: PeerChannel, hello: PeerHello, listener: PeerTransferListener)
  {
    this.channel = channel;
    this.listener = listener;
    channel.listen({
      onMessage: (message) => this.onMessage(message),
      onClose: () => this.closeOnce(null),
    });
    // 名乗れずに切れたときは、onClose で知らせる。
    this.sending = this.channel.send(toMessage(KIND.HELLO, toJson(hello))).catch(() => undefined);
  }

  // 値を本体にして送る。送り終えたら（相手の側で揃ったかは待たずに）戻る。
  // onSending は断片を1つ送るたびに呼ぶ。
  public send<TContent>(
    format: DataFormat<TContent, unknown>,
    content: TContent,
    label: string,
    onSending?: (progress: PeerProgress) => void
  ): Promise<void>
  {
    const body = format.encode(content);
    if(body.length > MAX_PEER_BODY_SIZE)
    {
      return Promise.reject(new Error(
        `大きすぎて送れない（${body.length} バイト。上限は ${MAX_PEER_BODY_SIZE} バイト）`
      ));
    }
    const start: StartMessage = { dataType: format.type, label, size: body.length };
    // 前の送信が失敗しても、次の送信は試す。
    const next = this.sending
      .catch(() => undefined)
      .then(() => this.sendBody(start, body, onSending));
    this.sending = next;
    return next;
  }

  public close(): void
  {
    this.channel.close();
  }

  private async sendBody(
    start: StartMessage,
    body: Uint8Array,
    onSending?: (progress: PeerProgress) => void
  ): Promise<void>
  {
    await this.channel.send(toMessage(KIND.START, toJson(start)));
    const report = (done: number): void => {
      onSending?.({ dataType: start.dataType, label: start.label, done, total: body.length });
    };
    report(0);
    for(let offset = 0; offset < body.length; offset += CHUNK_SIZE)
    {
      const chunk = body.subarray(offset, offset + CHUNK_SIZE);
      await this.channel.send(toMessage(KIND.CHUNK, chunk));
      report(offset + chunk.length);
    }
  }

  private onMessage(message: Uint8Array): void
  {
    if(this.isClosed)
    {
      return;
    }
    try
    {
      this.read(message);
    }
    catch(error)
    {
      // 決まりに合わない相手とは、続けても揃わないので切る。
      this.closeOnce(error instanceof Error ? error : new Error(String(error)));
      this.channel.close();
    }
  }

  private read(message: Uint8Array): void
  {
    const rest = message.subarray(1);
    switch(message[0])
    {
      case KIND.HELLO:
        this.listener.onHello(toHello(fromJson(rest)));
        return;
      case KIND.START:
        this.startReceiving(toStart(fromJson(rest)));
        return;
      case KIND.CHUNK:
        this.receiveChunk(rest);
        return;
      default:
        throw new Error(`知らない知らせが届いた（${message[0] ?? "空"}）`);
    }
  }

  private startReceiving(start: StartMessage): void
  {
    if(this.receiving != null)
    {
      throw new Error("前の本体を受け取りきる前に、次の本体が始まった");
    }
    this.receiving = { start, chunks: [], done: 0 };
    const { dataType, label, size } = start;
    this.listener.onReceiving({ dataType, label, done: 0, total: size });
    // 空の本体は、断片を待たずに揃う。
    this.finishIfComplete();
  }

  private receiveChunk(chunk: Uint8Array): void
  {
    const receiving = this.receiving;
    if(receiving == null)
    {
      throw new Error("本体の始まりより前に、断片が届いた");
    }
    if(receiving.done + chunk.length > receiving.start.size)
    {
      throw new Error("宣言した大きさを超えて、断片が届いた");
    }
    // 届いた message は通り道のものなので、写してから持つ。
    receiving.chunks.push(chunk.slice());
    receiving.done += chunk.length;
    const { dataType, label, size } = receiving.start;
    this.listener.onReceiving({ dataType, label, done: receiving.done, total: size });
    this.finishIfComplete();
  }

  private finishIfComplete(): void
  {
    const receiving = this.receiving;
    if(receiving == null || receiving.done < receiving.start.size)
    {
      return;
    }
    this.receiving = null;
    // 断片は本体に写し終えたら手放す。
    // 持ったまま onReceive を呼ぶと、受け取る側が使う間ずっと、本体と断片の両方がメモリに残る。
    const body = takeBody(receiving);
    this.listener.onReceive(receiving.start.dataType, body);
  }

  // 切れたことを1回だけ知らせる。
  private closeOnce(error: Error | null): void
  {
    if(this.isClosed)
    {
      return;
    }
    this.isClosed = true;
    this.receiving = null;
    this.listener.onClose(error);
  }
}

// 断片をつないだ本体を作り、断片は receiving から外す。
function takeBody(receiving: Receiving): Uint8Array<ArrayBuffer>
{
  const body = new Uint8Array(receiving.start.size);
  let offset = 0;
  for(const chunk of receiving.chunks.splice(0))
  {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

function toMessage(kind: number, rest: Uint8Array): Uint8Array
{
  const message = new Uint8Array(1 + rest.length);
  message[0] = kind;
  message.set(rest, 1);
  return message;
}

function toJson(value: object): Uint8Array
{
  return new TextEncoder().encode(JSON.stringify(value));
}

function fromJson(bytes: Uint8Array): unknown
{
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function toHello(value: unknown): PeerHello
{
  if(!isRecord(value) || typeof value.name !== "string")
  {
    throw new Error("名乗りの形が違う");
  }
  return { name: value.name };
}

function toStart(value: unknown): StartMessage
{
  if(!isRecord(value) || typeof value.dataType !== "string" || typeof value.label !== "string")
  {
    throw new Error("本体の始まりの形が違う");
  }
  const size = value.size;
  const isSize = (typeof size === "number" && Number.isSafeInteger(size) && size >= 0);
  if(!isSize || size > MAX_PEER_BODY_SIZE)
  {
    throw new Error(`本体の大きさが受け取れない値になっている（${String(size)}）`);
  }
  return { dataType: value.dataType, label: value.label, size };
}

function isRecord(value: unknown): value is Record<string, unknown>
{
  return typeof value === "object" && value != null;
}
