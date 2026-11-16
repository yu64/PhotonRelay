// モック表示用の固定データ。実際の転送は行わない。

export type ReceivedFile = {
  readonly name: string;
  readonly size: string;
  readonly time: string;
  readonly kind: FileKind;
  readonly sha256: string;
};

export type FileKind = "text" | "image" | "other";

export const qrHistory: readonly ReceivedFile[] = [
  {
    name: "報告.csv",
    size: "1.8 KB",
    time: "14:32",
    kind: "text",
    sha256: "bdc09047c2c32a1f5e9b77de0c4a6f13a2b8d91e44c0f8a7a1b3c5d752c12a7e",
  },
  {
    name: "photo.jpg",
    size: "96 KB",
    time: "14:29",
    kind: "image",
    sha256: "7a10beb0bc76c27d3c5bfe101b864e93bcb9bc2a2f2bd2a9ef67059490389335",
  },
  {
    name: "メモ.txt",
    size: "2.4 KB",
    time: "14:25",
    kind: "text",
    sha256: "3f2a8c015d9e6b1144aa0e7d2c9f8b3e61d0a4c5b7e2f9a8c3d1e0b477de91c0",
  },
];

export const p2pHistory: readonly ReceivedFile[] = [
  {
    name: "報告.csv",
    size: "1.8 KB",
    time: "14:32",
    kind: "text",
    sha256: "bdc09047c2c32a1f5e9b77de0c4a6f13a2b8d91e44c0f8a7a1b3c5d752c12a7e",
  },
  {
    name: "photo.jpg",
    size: "3.0 MB",
    time: "14:30",
    kind: "image",
    sha256: "7a10beb0bc76c27d3c5bfe101b864e93bcb9bc2a2f2bd2a9ef67059490389335",
  },
];

export const sendingFile = {
  name: "報告.csv",
  size: "1.8 KB",
  sha256: "3f2a8c015d9e6b1144aa0e7d2c9f8b3e61d0a4c5b7e2f9a8c3d1e0b477de91c0",
};

export const peerLabel = "Android のスマホ";

export const myId = "a8f3-k2q9";
export const peerId = "x7m2-p0d4";

// ブラウザが返すカメラ名の例（Android の Chrome）。加工せずにそのまま出す。
export const cameras: readonly string[] = [
  "camera2 0, facing back",
  "camera2 1, facing front",
  "camera2 2, facing back",
  "camera2 3, facing back",
];
