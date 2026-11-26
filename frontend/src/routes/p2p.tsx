import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { IconLink } from "@tabler/icons-react";
import * as Photon from "photon";
import { PeerStatus } from "@/p2p/PeerStatus";
import { usePeer } from "@/p2p/PeerContext";
import type { PeerState } from "@/p2p/usePeerConnection";
import { toConnectLabel, toStageLabel } from "@/p2p/PeerLabel";
import { PEER_LINK_FORMAT, toPeerLink } from "@/p2p/PeerLink";
import { PeerProgressBar } from "@/p2p/PeerProgressBar";
import { useCodeFormat } from "@/code/CodeFormatContext";
import { useReceived } from "@/received/ReceivedContext";
import { ReceivedList } from "@/received/ReceivedList";
import { CodeSheet } from "@/code/CodeSheet";
import { CopyButton } from "@/ui/CopyButton";
import { DropZone } from "@/ui/DropZone";
import { FieldMessage } from "@/ui/FieldMessage";
import { RunControls } from "@/ui/RunControls";
import { Stage } from "@/ui/Stage";
import { StageMessage } from "@/ui/StageMessage";
import { INPUT_CLASS, LABEL_CLASS } from "@/ui/style";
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

// 送信・受信画面と同じ組み立て。
// 左は、つながるまでは自分の ID を入れたリンクの QR、つながったら送るファイルの置き場になる。
// QR をスマホの標準カメラで読めば、相手の ID を入れた状態でこの画面が開く。
// PhotonRelay の「QRで受信」で読めば、受信画面から申し込める。
// 右の入力欄はつながったあとも残し（薄く出す）、「接続」と「切断」は同じ位置で入れ替わる。
// 接続と受け取ったものの一覧はアプリ全体で持つので、ほかの画面に移っても切れず、消えない。
// つなぐ方法は、今は仲介サーバーだけ（サーバーを使わない QR での交換は、まだ作っていない）。
// 仲介サーバーには、この画面を開いたときにつなぐ（QR だけを使う人を、外につながせないため）。
// 画面を開いたままで別のリンクを開いたら、入力欄をそのリンクの ID に入れ直す（key で作り直す）。
function P2pPage()
{
  const { peer: linkedPeer } = Route.useSearch();
  return (
    <P2pScreen
      key={linkedPeer ?? ""}
      linkedPeer={linkedPeer}
    />
  );
}

interface ScreenProps
{
  // 接続用のリンクから開いたときの、相手の ID。
  readonly linkedPeer: string | undefined;
}

function P2pScreen({ linkedPeer }: ScreenProps)
{
  const { items } = useReceived().peer;
  const peer = usePeer();
  const [peerInput, setPeerInput] = useState(linkedPeer ?? "");
  const isConnected = (peer.status === "CONNECTED");
  const onOpen = useEffectEvent(() => peer.start());
  useEffect(() => {
    onOpen();
  }, []);
  // つながらなかったら仲介サーバーにつなぎ直す。それ以外は入れた相手につなぐ。
  // Enter でもボタンでも同じことをするよう、ここで1つにする。
  const canStart = (
    peer.status === "FAILED"
    || ((peer.status === "IDLE" || peer.status === "READY") && peerInput.trim() !== "")
  );
  const startPeer = (): void => {
    if(peer.status === "FAILED")
    {
      peer.start();
    }
    else
    {
      peer.connect(peerInput);
    }
  };
  const isLinkedInput = (
    linkedPeer != null
    && peerInput === linkedPeer
    && (peer.status === "IDLE" || peer.status === "STARTING" || peer.status === "READY")
  );
  return (
    <TwoPane
      primary={(
        <Stage aspect="square">
          {(
            isConnected
              ? (
                <DropZone
                  multiple
                  onFiles={peer.sendFiles}
                >
                  <span>送るファイルをドラッグ、またはクリックして選択</span>
                  <span className="text-xs text-mute">いくつでも続けて送れます</span>
                </DropZone>
              )
              : <LinkQr peer={peer} />
          )}
        </Stage>
      )}
      secondary={(
        <div className="space-y-5">
          {/* QR は相手を探すきっかけだけで、ファイルはネットワークで運ぶ、という点を先に伝える。 */}
          <p className="text-xs text-sub">
            ファイルは端末どうしで直接、ネットワークで転送します。相手を探すのに仲介サーバーを使うので、インターネットが必要です。この画面を開くと、仲介サーバーにつなぎます。
          </p>
          <MyIdField myId={peer.myId} />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if(canStart)
              {
                startPeer();
              }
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
              disabled={isConnected || peer.status === "CONNECTING"}
              onChange={(event) => setPeerInput(event.target.value)}
            />
            {isLinkedInput && (
              <FieldMessage tone="sub">
                リンクから相手のIDを入れました。［接続］を押すとつながります。
              </FieldMessage>
            )}
          </form>
          <RunControls
            isRunning={isConnected}
            startLabel={toConnectLabel(peer)}
            stopLabel="切断"
            canStart={canStart}
            onToggle={() => {
              if(isConnected)
              {
                peer.disconnect();
              }
              else
              {
                startPeer();
              }
            }}
          />
          <PeerProgressBar peer={peer} />
          {isConnected && <PeerStatus peerName={peer.peerName} />}
          {/* P2P で受け取ったもの。送り返すことはないので「P2Pで送る」は出さない。 */}
          <ReceivedList items={items} />
        </div>
      )}
    />
  );
}

interface LinkQrProps
{
  readonly peer: PeerState;
}

// 自分の ID のリンクを1枚の QR にして、静止して出す。
// リンクは文字のまま QR に入るので、スマホの標準カメラで読んでも開ける。
function LinkQr({ peer }: LinkQrProps)
{
  const { myId } = peer;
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
      <StageMessage>{toStageLabel(peer)}</StageMessage>
    );
  }
  return (
    <div className="h-full p-[8%] [&>div]:rounded-lg">
      <CodeSheet sheet={[image]} />
    </div>
  );
}

interface MyIdProps
{
  readonly myId: string | null;
}

// 文字で渡すときは、ID かリンクをコピーする。
// ID が無いあいだのわけは左の枠に出すので、ここは「—」だけにする（言い方を2か所に持たないため）。
function MyIdField({ myId }: MyIdProps)
{
  return (
    <div>
      <p className={LABEL_CLASS}>自分のID</p>
      <p className="flex min-h-8 items-center gap-2 font-mono text-base">
        {(myId == null ? <span className="text-sm text-mute">—</span> : myId)}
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
