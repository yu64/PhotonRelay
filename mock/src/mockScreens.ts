// モックの全画面・全状態。デバッグ用メニューとスクリーンショット撮影（e2e/shots.spec.ts）で共有する。
export type MockScreen = {
  readonly name: string;
  readonly label: string;
  readonly path: string;
};

export const mockScreens: readonly MockScreen[] = [
  { name: "01-send-idle", label: "QR送信：未選択", path: "/send" },
  { name: "01b-send-ready", label: "QR送信：選択済み", path: "/send?s=ready" },
  { name: "02-send-sending", label: "QR送信：送信中", path: "/send?s=sending" },
  { name: "03-receive-idle", label: "QR受信：待機", path: "/receive" },
  { name: "04-receive-reading", label: "QR受信：受信中", path: "/receive?s=reading" },
  { name: "04b-receive-camera-menu", label: "QR受信：カメラ選択", path: "/receive?s=reading&cam=open" },
  { name: "04c-receive-offer", label: "QR受信：P2P申し込みを読んだ", path: "/receive?s=reading&ev=offer" },
  { name: "04d-receive-answer-connected", label: "QR受信：P2P応答を読んで接続", path: "/receive?s=reading&ev=connected" },
  { name: "04e-receive-peer", label: "QR受信：相手のIDを読んだ", path: "/receive?s=reading&ev=peer" },
  { name: "05-receive-reading-p2p", label: "QR受信：P2P接続中", path: "/receive?s=reading&p2p=1" },
  { name: "06-p2p-broker", label: "P2P：仲介サーバー", path: "/p2p" },
  { name: "06b-p2p-broker-link", label: "P2P：IDのリンクから開いた", path: "/p2p?peer=x7m2-p0d4" },
  { name: "07-p2p-direct", label: "P2P：サーバーなし（申し込む側）", path: "/p2p?m=direct" },
  { name: "07b-p2p-direct-answer", label: "P2P：サーバーなし（応答する側）", path: "/p2p?m=direct&role=answer" },
  { name: "08-p2p-connected", label: "P2P：接続後（仲介）", path: "/p2p?s=connected" },
  { name: "08b-p2p-direct-connected", label: "P2P：接続後（サーバーなし）", path: "/p2p?s=connected&m=direct" },
  { name: "09-python", label: "Python版", path: "/python/" },
  { name: "10-python-manual", label: "Python版：手順", path: "/python/manual" },
];
