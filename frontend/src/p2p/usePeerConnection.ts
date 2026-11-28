import { useEffect, useRef, useState } from "react";
import * as Photon from "photon";
import type { FileContent, PeerChannel, PeerProgress, ReadListener } from "photon";
import { formatSize } from "@/util/FileUtil";

// IDLE は仲介サーバーにまだつないでいない。FAILED は仲介サーバーにつながらなかった（線が切れて戻らなかった）。
export type PeerConnectionStatus
  = "IDLE" | "STARTING" | "FAILED" | "READY" | "CONNECTING" | "CONNECTED";

// いま出している進み具合。送っているのか受けているのかも持つ。
export interface PeerTransferProgress
{
  readonly direction: "SEND" | "RECEIVE";
  readonly progress: PeerProgress;
}

export interface PeerState
{
  // 仲介サーバーに名乗った自分の ID。名乗るまでは null。
  readonly myId: string | null;
  readonly status: PeerConnectionStatus;
  // つながっている相手の ID。つながっていなければ null。
  readonly peerId: string | null;
  // 相手が名乗った呼び名。つながっていないか、まだ名乗っていなければ null。
  readonly peerName: string | null;
  // 最後に送ったか受けたものの進み具合。切れたら消す。
  readonly progress: PeerTransferProgress | null;
  // 最後に起きた失敗。次の接続を始めると消す。
  readonly error: Error | null;
  // 仲介サーバーにつなぎ、名乗る。IDLE か FAILED のときだけ動き、ほかのときは何もしない。
  readonly start: () => void;
  // 人が入れた文字（ID かリンク）の相手につなぐ。仲介サーバーにまだつないでいなければ、先につなぐ。
  readonly connect: (input: string) => void;
  readonly disconnect: () => void;
  // 送る。失敗は error に出す。送っているあいだに呼べば、前のものを送り終えてから送る。
  readonly sendFile: (file: FileContent) => void;
  // 選んだファイルを、1つずつ読んで送る。
  readonly sendFiles: (files: readonly File[]) => void;
}

// 仲介サーバー（PeerJS）を通して、相手と1本だけつなぐ。
// アプリ全体で1つだけ使う（PeerProvider）。画面を切り替えても接続を保つため。
// 仲介サーバーには、start か connect が呼ばれるまでつながない。QR だけを使う人を、外につながせないため。
// 一度名乗ったら、アプリを開いているあいだは名乗り続け、相手からつないでくるのも受ける。
// つながっているあいだに来た別の相手は断る。
// 両側が同時に互いへつなぎ、同じ相手と2本できたときは、ID の小さい側から張った1本を両側で残す。
// 受け取った本体は、封筒に書かれた種類が合う listeners に渡す（useReader と同じ on で作る）。
export function usePeerConnection(listeners: readonly ReadListener[]): PeerState
{
  const [myId, setMyId] = useState<string | null>(null);
  const [status, setStatus] = useState<PeerConnectionStatus>("IDLE");
  const [peerId, setPeerId] = useState<string | null>(null);
  const [peerName, setPeerName] = useState<string | null>(null);
  const [progress, setProgress] = useState<PeerTransferProgress | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const broker = useRef<Photon.PeerJsBroker | null>(null);
  // 仲介サーバーにつなぎに行っている（つないだ）ところ。connect はこれを待ってから相手につなぐ。
  // つながらなかったら null に戻し、また start できるようにする。
  const opening = useRef<Promise<Photon.PeerJsBroker | null> | null>(null);
  const transfer = useRef<Photon.PeerTransfer | null>(null);
  // 自分から線を張りに行っている（張った線でつながっている）相手の ID。そうでなければ null。
  // これと transfer がどちらもあれば、transfer は自分から張った線のもの。
  // 同じ相手から来た線と、どちらを残すかを決めるのに使う。
  const ownLine = useRef<string | null>(null);
  // 描画のたびに作り直される listeners の、最新のものを受け取りで使う。
  const latestListeners = useRef(listeners);
  useEffect(() => {
    latestListeners.current = listeners;
  });

  // 通り道の上で送り受けを始める。切れたら、また名乗っただけの状態に戻る。
  const attach = (channel: PeerChannel, connectedId: string, isOwn: boolean): void => {
    const created = new Photon.PeerTransfer(channel, { name: toDeviceName() }, {
      onHello: (hello) => setPeerName(hello.name),
      onReceiving: (received) => setProgress({ direction: "RECEIVE", progress: received }),
      onReceive: (dataType, body) => {
        const listener = latestListeners.current.find((each) => each.format.type === dataType);
        listener?.onReceive(body);
      },
      onClose: (closeError) => {
        if(transfer.current !== created)
        {
          return;
        }
        transfer.current = null;
        if(isOwn)
        {
          ownLine.current = null;
        }
        setStatus("READY");
        setPeerId(null);
        setPeerName(null);
        setProgress(null);
        if(closeError != null)
        {
          setError(closeError);
        }
      },
    });
    transfer.current = created;
    setPeerId(connectedId);
    setStatus("CONNECTED");
  };
  // 相手からのものは、つながっていなければ受ける。effect の中から使うので ref に置く。
  const accept = useRef(attach);
  useEffect(() => {
    accept.current = attach;
  });

  // 仲介サーバーにつなぐ。つなぎに行っている途中かつないだあとなら、そのときのものを返す。
  // つながらなかったら FAILED にして null を返す（失敗は error に出す）。
  const open = (): Promise<Photon.PeerJsBroker | null> => {
    if(opening.current != null)
    {
      return opening.current;
    }
    setError(null);
    setStatus("STARTING");
    const created: Promise<Photon.PeerJsBroker | null> = Photon.PeerJsBroker.open({
      onConnection: (channel, connectedId) => {
        // 同じ相手へ自分からも線を張っていれば、ID の小さい側から張った方を残す（両側で同じ1本になる）。
        if(ownLine.current === connectedId)
        {
          const myOwnId = broker.current?.id;
          if(myOwnId == null || myOwnId < connectedId)
          {
            channel.close();
            return;
          }
          // 相手から来た方を残す。自分から張った線は、つながっていれば閉じ、張っている途中なら開いたときに閉じる。
          ownLine.current = null;
          const own = transfer.current;
          transfer.current = null;
          own?.close();
        }
        if(transfer.current != null)
        {
          channel.close();
          return;
        }
        // 別の相手へ張りに行っている途中なら、その線は開いたときに閉じる。
        ownLine.current = null;
        setError(null);
        accept.current(channel, connectedId, false);
      },
      onError: (brokerError) => {
        setError(brokerError);
        // つなぎ直すのを諦めて閉じていれば、FAILED にして、また start できるようにする。
        const current = broker.current;
        if(current?.isDestroyed === true)
        {
          close(current);
        }
      },
      // つなぎ直せたら、切れていたあいだの失敗は消す。
      onReconnect: () => setError(null),
    })
      .then((opened) => {
        // 待っているあいだに画面ごと閉じられていれば、捨てる。
        if(opening.current !== created)
        {
          opened.destroy();
          return null;
        }
        broker.current = opened;
        setMyId(opened.id);
        setStatus("READY");
        return opened;
      })
      .catch((openError: unknown) => {
        if(opening.current === created)
        {
          opening.current = null;
          setStatus("FAILED");
          setError(toError(openError));
        }
        return null;
      });
    opening.current = created;
    return created;
  };

  // 使えなくなった broker を手放して FAILED にする。つながっていた相手とも、もう送り受けできない。
  const close = (closed: Photon.PeerJsBroker): void => {
    if(broker.current !== closed)
    {
      return;
    }
    broker.current = null;
    opening.current = null;
    const closing = transfer.current;
    transfer.current = null;
    ownLine.current = null;
    closing?.close();
    setMyId(null);
    setPeerId(null);
    setPeerName(null);
    setProgress(null);
    setStatus("FAILED");
  };

  const start = (): void => {
    void open();
  };

  useEffect(() => {
    return () => {
      opening.current = null;
      transfer.current?.close();
      transfer.current = null;
      broker.current?.destroy();
      broker.current = null;
    };
  }, []);

  const connect = (input: string): void => {
    if(transfer.current != null || status === "CONNECTING")
    {
      return;
    }
    const targetId = Photon.toPeerId(input);
    if(targetId == null)
    {
      setError(new Error("相手の ID の形が違います（a8f3-k2q9 のような形です）"));
      return;
    }
    setError(null);
    const run = async (): Promise<void> => {
      const opened = await open();
      // 仲介サーバーにつながらなければ、open が FAILED にして失敗を出している。
      if(opened == null)
      {
        return;
      }
      if(targetId === opened.id)
      {
        setError(new Error("自分の ID です。相手の画面に出ている ID を入れてください"));
        return;
      }
      // 待っているあいだに、相手からつないできていれば、そちらを使う。
      if(transfer.current != null)
      {
        return;
      }
      ownLine.current = targetId;
      setStatus("CONNECTING");
      const channel = await opened.connect(targetId);
      // つなぎに行っているあいだに、相手からつないできていれば、そちらを使う。
      // 同じ相手から来た方を残すと決めたときも（ownLine が消えている）。
      if(transfer.current != null || ownLine.current !== targetId)
      {
        if(ownLine.current === targetId)
        {
          ownLine.current = null;
        }
        channel.close();
        return;
      }
      attach(channel, targetId, true);
    };
    run().catch((connectError: unknown) => {
      if(ownLine.current === targetId)
      {
        ownLine.current = null;
      }
      if(transfer.current == null)
      {
        setStatus("READY");
      }
      setError(toError(connectError));
    });
  };

  const disconnect = (): void => {
    transfer.current?.close();
  };

  const sendOne = (file: FileContent): Promise<void> => {
    const current = transfer.current;
    if(current == null)
    {
      return Promise.reject(new Error("相手とつながっていません"));
    }
    return current.send(Photon.DataFormat.FILE, file, file.name, (sent) => {
      setProgress({ direction: "SEND", progress: sent });
    });
  };

  const sendFile = (file: FileContent): void => {
    setError(null);
    sendOne(file).catch((sendError: unknown) => setError(toError(sendError)));
  };

  const sendFiles = (files: readonly File[]): void => {
    setError(null);
    // 1つずつ読んで送る。全部を先に読むと、そのぶんメモリを使うため。
    const run = async (): Promise<void> => {
      for(const file of files)
      {
        if(file.size > Photon.MAX_PEER_BODY_SIZE)
        {
          const limit = formatSize(Photon.MAX_PEER_BODY_SIZE);
          throw new Error(`${file.name} は大きすぎます（上限は ${limit}）`);
        }
        const data = new Uint8Array(await file.arrayBuffer());
        await sendOne({ name: file.name, data });
      }
    };
    run().catch((sendError: unknown) => setError(toError(sendError)));
  };

  return {
    myId,
    status,
    peerId,
    peerName,
    progress,
    error,
    start,
    connect,
    disconnect,
    sendFile,
    sendFiles,
  };
}

// 相手の画面に出す、こちらの呼び名。
function toDeviceName(): string
{
  return (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ? "スマホ" : "PC");
}

function toError(value: unknown): Error
{
  return (value instanceof Error ? value : new Error(String(value)));
}
