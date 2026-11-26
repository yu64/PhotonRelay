import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { IconLink } from "@tabler/icons-react";
import * as Photon from "photon";
import { FileDrop } from "@/p2p/FileDrop";
import { usePeer } from "@/p2p/usePeer";
import type { PeerState } from "@/p2p/usePeer";
import { useCodeFormat } from "@/photon/CodeFormatContext";
import { ReceivedList } from "@/receive/ReceivedList";
import { useReceivedList } from "@/receive/useReceivedList";
import { CodeSheet } from "@/send/CodeSheet";
import { CopyButton } from "@/ui/CopyButton";
import { ProgressBar } from "@/ui/ProgressBar";
import { buttonClass, ICON_BUTTON_CLASS, INPUT_CLASS, LABEL_CLASS } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";
import { formatSize } from "@/util/FileUtil";

interface Search
{
  // 接続用のリンク（…#/p2p?peer=ID）から開いたときの、相手の ID。
  readonly peer?: string;
}

export const Route = createFileRoute("/p2p")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    peer: (typeof raw.peer === "string" ? raw.peer : undefined),
  }),
  component: P2pPage,
});

// 送信・受信画面と同じ組み立て。左は大きさ固定の表示欄、右は 設定 → ボタン → ゲージ → 履歴。
// 左は、つながるまでは自分の ID を入れたリンクの QR、つながったら送るファイルの置き場になる。
// QR をスマホの標準カメラで読めば、相手の ID を入れた状態でこの画面が開く。
// 右の入力欄はつながったあとも残し（薄く出す）、「接続」と「切断」は同じ位置で入れ替わる。
// つなぐ方法は、今は仲介サーバーだけ（サーバーを使わない QR での交換は、まだ作っていない）。
function P2pPage()
{
  const { peer: linkedPeer } = Route.useSearch();
  const { items, add } = useReceivedList();
  const listeners = [
    Photon.on(Photon.DataFormat.FILE, (file) => add(file.name, file.data)),
  ];
  const peer = usePeer(listeners);
  const [peerInput, setPeerInput] = useState(linkedPeer ?? "");
  const [sendError, setSendError] = useState<Error | null>(null);
  const isConnected = (peer.status === "CONNECTED");
  const sendFiles = async (files: readonly File[]): Promise<void> => {
    setSendError(null);
    try
    {
      // 1つずつ読んで送る。全部を先に読むと、そのぶんメモリを使うため。
      for(const file of files)
      {
        if(file.size > Photon.MAX_PEER_BODY_SIZE)
        {
          throw new Error(`${file.name} は大きすぎます（上限は ${formatSize(Photon.MAX_PEER_BODY_SIZE)}）`);
        }
        const data = new Uint8Array(await file.arrayBuffer());
        await peer.sendFile({ name: file.name, data });
      }
    }
    catch(error)
    {
      setSendError(error instanceof Error ? error : new Error(String(error)));
    }
  };
  const error = peer.error ?? sendError;
  return (
    <TwoPane
      primary={(
        <div className="aspect-square overflow-hidden rounded-lg">
          {(
            isConnected
              ? <FileDrop onFiles={(files) => void sendFiles(files)} />
              : <LinkQr myId={peer.myId} />
          )}
        </div>
      )}
      secondary={(
        <div className="space-y-5">
          {/* QR は相手を探すきっかけだけで、ファイルはネットワークで運ぶ、という点を先に伝える。 */}
          <p className="text-xs text-sub">
            ファイルは端末どうしで直接、ネットワークで転送します。相手を探すのに仲介サーバーを使うので、インターネットが必要です。
          </p>
          <MyIdField myId={peer.myId} />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              peer.connect(peerInput);
            }}
          >
            <label
              htmlFor="peer-id"
              className={`block ${LABEL_CLASS}`}
            >
              相手のID
            </label>
            <input
              id="peer-id"
              className={`w-full ${INPUT_CLASS}`}
              placeholder="x7m2-p8d4"
              autoComplete="off"
              value={(isConnected ? (peer.peerId ?? "") : peerInput)}
              disabled={peer.status !== "READY"}
              onChange={(event) => setPeerInput(event.target.value)}
            />
            {(linkedPeer != null && peer.status === "READY") && (
              <p className="mt-1.5 text-xs text-sub">リンクから相手のIDを入れました。［接続］を押すとつながります。</p>
            )}
          </form>
          <ConnectButton
            peer={peer}
            peerInput={peerInput}
          />
          <div>
            <ProgressBar
              ratio={toProgressRatio(peer)}
              left={toProgressLabel(peer)}
              right={toSizeLabel(peer)}
            />
            {error != null && (
              <p className="mt-1.5 text-xs text-ng">{error.message}</p>
            )}
          </div>
          {isConnected && (
            <p className="flex items-center gap-2 text-sm text-sub">
              <span className="inline-block size-2 rounded-full bg-ok-strong" />
              <span>P2P：{peer.peerName ?? "相手"}と接続済み</span>
            </p>
          )}
          <ReceivedList items={items} />
        </div>
      )}
    />
  );
}

interface MyIdProps
{
  readonly myId: string | null;
}

// 自分の ID を入れた、この画面を開くリンク。
function toLink(myId: string): string
{
  return `${location.origin}${location.pathname}#/p2p?peer=${myId}`;
}

// 自分の ID のリンクを1枚の QR にして、静止して出す。
// リンクは文字のまま QR に入るので、スマホの標準カメラで読んでも開ける。
function LinkQr({ myId }: MyIdProps)
{
  const codeFormat = useCodeFormat();
  const image = useMemo(
    () => (myId == null ? null : codeFormat.draw(new TextEncoder().encode(toLink(myId)))),
    [codeFormat, myId]
  );
  if(image == null)
  {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-mute/60 text-sm text-sub">
        仲介サーバーにつないでいます…
      </div>
    );
  }
  return (
    <div className="h-full p-[8%] [&>div]:rounded-lg">
      <CodeSheet sheet={[image]} />
    </div>
  );
}

// 文字で渡すときは、ID かリンクをコピーする。
function MyIdField({ myId }: MyIdProps)
{
  return (
    <div>
      <p className={LABEL_CLASS}>自分のID</p>
      <p className="flex min-h-8 items-center gap-2 font-mono text-base">
        {(myId == null ? <span className="text-sm text-mute">取得中…</span> : myId)}
        {myId != null && (
          <>
            <CopyButton
              text={myId}
              label="自分のIDをコピー"
            />
            <button
              type="button"
              aria-label="接続用のリンクをコピー"
              title="接続用のリンクをコピー"
              className={ICON_BUTTON_CLASS}
              onClick={() => {
                void navigator.clipboard.writeText(toLink(myId));
              }}
            >
              <IconLink size={16} />
            </button>
          </>
        )}
      </p>
    </div>
  );
}

interface ConnectButtonProps
{
  readonly peer: PeerState;
  readonly peerInput: string;
}

// 「接続」と「切断」を同じ位置で入れ替える。
function ConnectButton({ peer, peerInput }: ConnectButtonProps)
{
  if(peer.status === "CONNECTED")
  {
    return (
      <button
        type="button"
        className={buttonClass("secondary", true)}
        onClick={peer.disconnect}
      >
        切断
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={peer.status !== "READY" || peerInput.trim() === ""}
      className={buttonClass("primary", true)}
      onClick={() => peer.connect(peerInput)}
    >
      {(peer.status === "CONNECTING" ? "接続しています…" : "接続")}
    </button>
  );
}

function toProgressRatio(peer: PeerState): number
{
  const progress = peer.progress?.progress;
  if(progress == null)
  {
    return 0;
  }
  return (progress.total === 0 ? 1 : progress.done / progress.total);
}

function toProgressLabel(peer: PeerState): string
{
  switch(peer.status)
  {
    case "STARTING":
      return "仲介サーバーにつないでいます";
    case "READY":
      return "未接続";
    case "CONNECTING":
      return "接続しています";
    case "CONNECTED":
      break;
  }
  const current = peer.progress;
  if(current == null)
  {
    return "接続済み";
  }
  const { done, total, label } = current.progress;
  const isDone = (done >= total);
  const verb = (
    current.direction === "SEND"
      ? (isDone ? "送信しました" : "送信中")
      : (isDone ? "受信しました" : "受信中")
  );
  return `${verb}　${label}`;
}

function toSizeLabel(peer: PeerState): string | undefined
{
  const progress = peer.progress?.progress;
  if(progress == null)
  {
    return undefined;
  }
  return `${formatSize(progress.done)} / ${formatSize(progress.total)}`;
}
