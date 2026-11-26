import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { IconLink } from "@tabler/icons-react";
import * as Photon from "photon";
import { FileDrop } from "@/p2p/FileDrop";
import { PeerConnected } from "@/p2p/PeerConnected";
import { usePeerContext } from "@/p2p/PeerContext";
import { PEER_LINK_FORMAT, toPeerLink } from "@/p2p/PeerLink";
import { PeerProgressBar } from "@/p2p/PeerProgressBar";
import type { PeerState } from "@/p2p/usePeer";
import { useCodeFormat } from "@/photon/CodeFormatContext";
import { useReceived } from "@/receive/ReceivedContext";
import { ReceivedList } from "@/receive/ReceivedList";
import { CodeSheet } from "@/send/CodeSheet";
import { CopyButton } from "@/ui/CopyButton";
import { buttonClass, INPUT_CLASS, LABEL_CLASS } from "@/ui/style";
import { TwoPane } from "@/ui/TwoPane";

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
// PhotonRelay の「QRで受信」で読めば、受信画面から申し込める。
// 右の入力欄はつながったあとも残し（薄く出す）、「接続」と「切断」は同じ位置で入れ替わる。
// 接続と受け取ったものの一覧はアプリ全体で持つので、ほかの画面に移っても切れず、消えない。
// つなぐ方法は、今は仲介サーバーだけ（サーバーを使わない QR での交換は、まだ作っていない）。
function P2pPage()
{
  const { peer: linkedPeer } = Route.useSearch();
  const { items } = useReceived().peer;
  const peer = usePeerContext();
  const [peerInput, setPeerInput] = useState(linkedPeer ?? "");
  const isConnected = (peer.status === "CONNECTED");
  return (
    <TwoPane
      primary={(
        <div className="aspect-square overflow-hidden rounded-lg">
          {(
            isConnected
              ? <FileDrop onFiles={peer.sendFiles} />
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
          <PeerProgressBar peer={peer} />
          {isConnected && <PeerConnected peerName={peer.peerName} />}
          {/* P2P で受け取ったもの。送り返すことはないので「P2Pで送る」は出さない。 */}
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

// 自分の ID のリンクを1枚の QR にして、静止して出す。
// リンクは文字のまま QR に入るので、スマホの標準カメラで読んでも開ける。
function LinkQr({ myId }: MyIdProps)
{
  const codeFormat = useCodeFormat();
  // リンクの封筒は1枚で戻せるので、最初の1枚だけを出す。
  const image = useMemo(() => {
    if(myId == null)
    {
      return null;
    }
    const next = Photon.createCodes(myId, PEER_LINK_FORMAT, codeFormat).codes.next();
    return (next.done === true ? null : next.value);
  }, [codeFormat, myId]);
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
            <CopyButton
              text={toPeerLink(myId)}
              label="接続用のリンクをコピー"
              icon={IconLink}
            />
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
