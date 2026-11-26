import type { DataConnection } from "peerjs";
import type { PeerChannel, PeerChannelListener } from "photon-p2p/PeerChannel";

// 送りかけがこれを超えたら、LOW_WATER まで減るのを待つ。
// PeerJS は 8MiB を超えると自分で溜め込むので、それより十分小さくして、送った分を進み具合に出せるようにする。
const HIGH_WATER = 1024 * 1024;
const LOW_WATER = 256 * 1024;

// PeerJS の DataConnection（serialization は "raw"）を PeerChannel にしたもの。
// 作った時点から届いたものを受け、listen までは溜めておく。
export class PeerJsChannel implements PeerChannel
{
  private readonly connection: DataConnection;
  private listener: PeerChannelListener | null = null;
  private readonly queued: Uint8Array[] = [];
  // 送りかけが減るのを待っているもの。切れたときにも起こす。
  private readonly waiters = new Set<() => void>();
  private isClosed = false;

  public constructor(connection: DataConnection)
  {
    this.connection = connection;
    connection.on("data", (data) => this.deliver(data));
    connection.on("close", () => this.markClosed());
    // 失敗のあとは使えないので、閉じて close で知らせる。
    connection.on("error", () => connection.close());
  }

  public async send(message: Uint8Array): Promise<void>
  {
    if(this.isClosed || !this.connection.open)
    {
      throw new Error("相手との接続が切れている");
    }
    await this.connection.send(message);
    await this.drain();
  }

  public listen(listener: PeerChannelListener): void
  {
    if(this.listener != null)
    {
      throw new Error("listen は1回だけ呼ぶ");
    }
    this.listener = listener;
    for(const message of this.queued.splice(0))
    {
      listener.onMessage(message);
    }
    if(this.isClosed)
    {
      listener.onClose();
    }
  }

  public close(): void
  {
    this.connection.close();
    // PeerJS は自分で閉じたときに close を出さないことがあるので、ここでも閉じたことにする。
    this.markClosed();
  }

  private deliver(data: unknown): void
  {
    const message = toBytes(data);
    if(message == null || this.isClosed)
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

  private drain(): Promise<void>
  {
    const channel = this.connection.dataChannel;
    if(channel.bufferedAmount <= HIGH_WATER)
    {
      return Promise.resolve();
    }
    channel.bufferedAmountLowThreshold = LOW_WATER;
    return new Promise((resolve) => {
      const wake = (): void => {
        channel.removeEventListener("bufferedamountlow", wake);
        this.waiters.delete(wake);
        resolve();
      };
      this.waiters.add(wake);
      channel.addEventListener("bufferedamountlow", wake);
    });
  }

  private markClosed(): void
  {
    if(this.isClosed)
    {
      return;
    }
    this.isClosed = true;
    for(const wake of [...this.waiters])
    {
      wake();
    }
    this.listener?.onClose();
  }
}

// "raw" では、送ったバイト列は ArrayBuffer で届く。文字など、それ以外は読まない。
function toBytes(data: unknown): Uint8Array | null
{
  if(data instanceof ArrayBuffer)
  {
    return new Uint8Array(data);
  }
  if(ArrayBuffer.isView(data))
  {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}
