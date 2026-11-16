import { createFileRoute } from "@tanstack/react-router";
import { IconCamera, IconCheck } from "@tabler/icons-react";
import { CopyButton } from "../components/CopyButton";
import { DropZone } from "../components/DropZone";
import { FileList } from "../components/FileList";
import { PeerStatus } from "../components/PeerStatus";
import { ProgressBar } from "../components/ProgressBar";
import { QrSheet } from "../components/QrSheet";
import { RunControls } from "../components/RunControls";
import { Segmented } from "../components/Segmented";
import { Stage } from "../components/Stage";
import { StepBadge } from "../components/StepBadge";
import { TwoPane } from "../components/TwoPane";
import { myId, p2pHistory, peerId } from "../mockData";
import { buttonClass, inputClass, labelClass } from "../ui";

type Method = "broker" | "direct";

type Search = {
  s?: "idle" | "connected";
  m?: Method;
  role?: "answer";
  peer?: string;
};

export const Route = createFileRoute("/p2p")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    s: (raw.s === "connected" ? "connected" : undefined),
    m: (raw.m === "direct" ? "direct" : undefined),
    // 接続情報のリンク（…/#/p2p?offer=…）から開いたときは、「この相手と接続」を押したのと同じく応答側になる。
    role: ((raw.role === "answer" || raw.offer != null) ? "answer" : undefined),
    // IDのリンク（…/#/p2p?peer=…）から開いたときは、相手のIDを入れた状態で始める。接続は押してから。
    peer: (typeof raw.peer === "string" ? raw.peer : undefined),
  }),
  component: P2pPage,
});

// 送信・受信画面と同じ組み立て。左は大きさ固定の表示欄、右は 設定 → ボタン → ゲージ → 履歴。
// 左は、未接続のあいだは相手に読ませる QR（1枚）、接続後は送るファイルの置き場になる。
// 右の入力欄は接続後も残し（薄く出す）、「接続」と「切断」は同じ位置で入れ替わる。
function P2pPage()
{
  const { s, m, role, peer } = Route.useSearch();
  const connected = (s === "connected");
  const method: Method = ((m ?? (role === "answer" ? "direct" : undefined)) ?? "broker");
  // 「QRで受信」で相手の接続情報を読み、「この相手と接続」から来たとき。応答を見せて待つ側になる。
  const answer = (method === "direct" && role === "answer" && !connected);
  const query = (method === "direct" ? "m=direct" : "");
  return (
    <TwoPane
      primary={(
        <Stage aspect="square">
          <StageContent
            connected={connected}
            method={method}
            answer={answer}
          />
        </Stage>
      )}
      secondary={(
        <div className="space-y-5">
          <Segmented
            label="接続方法"
            options={["仲介サーバーを使う", "サーバーを使わない"]}
            value={(method === "broker" ? "仲介サーバーを使う" : "サーバーを使わない")}
            hrefs={["#/p2p", "#/p2p?m=direct"]}
            disabled={connected}
          />
          {/* どちらの方式もファイルはネットワークで運ぶ。QR は接続のきっかけだけ、という点を選ぶ前に伝える。 */}
          <p className="-mt-3 text-xs text-sub">
            どちらもネットワークで転送します。仲介サーバーを使うにはインターネットが必要で、使わない場合は相手と同じネットワークにいる必要があります。
          </p>
          {(method === "broker"
            ? (
              <BrokerFields
                connected={connected}
                peer={peer}
              />
            )
            : (answer ? <AnswerFields /> : <DirectFields connected={connected} />)
          )}
          <RunControls
            running={(connected || answer)}
            startLabel="接続"
            stopLabel={(answer ? "中止" : "切断")}
            href={((connected || answer) ? `#/p2p?${query}` : `#/p2p?s=connected${(query === "" ? "" : "&" + query)}`)}
          />
          <ProgressBar
            ratio={(connected ? 0.4 : 0)}
            left={(connected ? "送信中　資料.pdf" : (answer ? "相手の読み取りを待っています" : "未接続"))}
            right={(connected ? "1.2 / 3.0 MB" : undefined)}
          />
          {connected && <PeerStatus />}
          {connected && <FileList files={p2pHistory} />}
        </div>
      )}
    />
  );
}

type StageContentProps = {
  connected: boolean;
  method: Method;
  answer: boolean;
};

function StageContent({ connected, method, answer }: StageContentProps)
{
  if(connected) return <DropZone fill />;
  return <SingleQr seed={(method === "broker" ? 7 : (answer ? 13 : 11))} />;
}

type SingleQrProps = {
  seed: number;
};

// 自分の ID・接続情報・応答は、どれも QR 1枚に収まるので静止表示にする。
// 中身は PhotonRelay を開くリンク（…/#/p2p?peer=ID、…/#/p2p?offer=接続情報）。
// スマホの標準カメラで読めば PhotonRelay が開き、PhotonRelay の「QRで受信」や読み取りボタンで読めば申し込みとして扱う。
// ファイルを運ぶ QR は独自の形式のままで、リンクにするのは接続用の1枚だけ。
function SingleQr({ seed }: SingleQrProps)
{
  return (
    <div className="flex h-full items-center justify-center bg-white p-[12%]">
      <div className="w-full">
        <QrSheet
          count={1}
          seed={seed}
        />
      </div>
    </div>
  );
}

type FieldsProps = {
  connected: boolean;
};

type BrokerFieldsProps = {
  connected: boolean;
  peer?: string;
};

// 左の QR は自分の ID を入れたリンク。文字で渡すときは ID かリンクをコピーする。
function BrokerFields({ connected, peer }: BrokerFieldsProps)
{
  const link = `${location.origin}${location.pathname}#/p2p?peer=${myId}`;
  return (
    <>
      <div>
        <p className={labelClass}>自分のID</p>
        <p className="flex items-center gap-2 font-mono text-base">
          {myId}
          <CopyButton
            text={myId}
            label="自分のIDをコピー"
          />
          <CopyButton
            text={link}
            label="接続用のリンクをコピー"
            link
          />
        </p>
      </div>
      <div>
        <p className={labelClass}>相手のID</p>
        <div className="flex gap-2">
          <input
            className={inputClass}
            placeholder="x7m2-p0d4"
            defaultValue={(connected ? peerId : peer)}
            disabled={connected}
          />
          <ScanButton disabled={connected} />
        </div>
        {(peer != null && !connected) && (
          <p className="mt-1.5 text-xs text-sub">リンクから相手のIDを入れました。［接続］を押すとつながります。</p>
        )}
      </div>
    </>
  );
}

// サーバーを使わない接続は往復が要るので、2段階で見せる。
// 相手は「QRで受信」でも、P2P 画面のカメラボタンでも読み取れる（どちらも同じ読み取り部品）。
function DirectFields({ connected }: FieldsProps)
{
  return (
    <>
      <div>
        <p className="mb-1.5 flex items-center gap-2 text-sm">
          <StepBadge n={1} />
          表示中のQRを相手の PhotonRelay で読み取ってもらう
        </p>
        <div className="flex items-center gap-2 pl-8 text-xs text-sub">
          読み取れないときは、コピーして相手に送る
          <CopyButton
            text="（接続用のQRの中身）"
            label="接続用のQRの中身をコピー"
          />
        </div>
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-2 text-sm">
          <StepBadge n={2} />
          相手の画面に出た接続用のQRを読み取る
        </p>
        <div className="flex gap-2 pl-8">
          <input
            className={inputClass}
            placeholder="送られてきた文字を貼り付け"
            disabled={connected}
          />
          <ScanButton disabled={connected} />
        </div>
      </div>
    </>
  );
}

// 申し込みを受けた側。手順1は済んでいて、応答を相手に読み取ってもらうのを待つ。
// 相手が読み取ると自動で接続する。
function AnswerFields()
{
  return (
    <>
      <div className="flex items-center gap-2 text-sm text-sub">
        <StepBadge n={1} />
        相手の接続用のQRを読み取りました
        <IconCheck
          size={16}
          className="text-ok-strong"
        />
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-2 text-sm">
          <StepBadge n={2} />
          表示中のQRを相手に読み取ってもらう
        </p>
        <div className="flex items-center gap-2 pl-8 text-xs text-sub">
          読み取れないときは、コピーして相手に送る
          <CopyButton
            text="（接続用のQRの中身）"
            label="接続用のQRの中身をコピー"
          />
        </div>
      </div>
    </>
  );
}

type ScanButtonProps = {
  disabled: boolean;
};

function ScanButton({ disabled }: ScanButtonProps)
{
  return (
    <button
      type="button"
      aria-label="QRを読み取る"
      title="QRを読み取る"
      disabled={disabled}
      className={buttonClass("secondary")}
    >
      <IconCamera size={18} />
    </button>
  );
}
