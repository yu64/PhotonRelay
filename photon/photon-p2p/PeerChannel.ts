// 相手とつながった1本の通り道。バイト列を、送った順に欠けずに運ぶ。
// どうつないだか（仲介サーバー、QR での交換）は知らない。
export interface PeerChannel
{
  // 1つ送る。相手に届くのを待たずに戻るが、送りかけが溜まっているあいだは、空くまで待ってから戻る。
  // 切れていれば失敗する。
  send(message: Uint8Array): Promise<void>;
  // 受け取り口を付ける。1回だけ呼ぶ。付ける前に届いたものは、付けたときに順に渡す。
  listen(listener: PeerChannelListener): void;
  close(): void;
}

export interface PeerChannelListener
{
  onMessage(message: Uint8Array): void;
  // 自分で close したときも呼ぶ。
  onClose(): void;
}
