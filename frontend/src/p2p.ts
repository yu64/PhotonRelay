// QRシグナリングの WebRTC ピア。SDP(offer/answer) は光学コーデック経由で交換し、
// 接続後はファイル本体を DataChannel で直接流す（ブローカー不要・完全ローカル）。
// SDP を運ぶ光学転送は UI 側（既存の光学up/down）が担い、ここは文字列 API で受け渡す。

export class QrPeer
{
  private readonly pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  public onOpen: () => void = () => {};
  public onData: (data: string | ArrayBuffer) => void = () => {};

  public constructor()
  {
    // STUN/TURN なし。LAN のホスト候補だけで繋ぐ（SDP を小さく保つ）。
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.pc.ondatachannel = (e) => this.bind(e.channel);
  }

  // A 側：DataChannel を作って offer を返す。
  public async createOffer(): Promise<string>
  {
    this.bind(this.pc.createDataChannel("file"));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    await this.iceComplete();
    return JSON.stringify(this.pc.localDescription);
  }

  // B 側：offer を受けて answer を返す。
  public async acceptOffer(offerSdp: string): Promise<string>
  {
    await this.pc.setRemoteDescription(JSON.parse(offerSdp) as RTCSessionDescriptionInit);
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    await this.iceComplete();
    return JSON.stringify(this.pc.localDescription);
  }

  // A 側：answer を受けて接続を確立する。
  public async acceptAnswer(answerSdp: string): Promise<void>
  {
    await this.pc.setRemoteDescription(JSON.parse(answerSdp) as RTCSessionDescriptionInit);
  }

  public send(data: string | ArrayBuffer): void
  {
    // 文字列（制御JSON）とバイナリ（チャンク）の両方を同じチャネルで流す。
    this.channel?.send(data as string);
  }

  // ICE 収集完了まで待ち、候補込みの SDP を1回で得る（非トリクル）。
  private iceComplete(): Promise<void>
  {
    return new Promise((resolve) =>
    {
      if(this.pc.iceGatheringState === "complete")
      {
        resolve();
        return;
      }
      const check = () =>
      {
        if(this.pc.iceGatheringState === "complete")
        {
          this.pc.removeEventListener("icegatheringstatechange", check);
          resolve();
        }
      };
      this.pc.addEventListener("icegatheringstatechange", check);
    });
  }

  private bind(channel: RTCDataChannel): void
  {
    this.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onopen = () => this.onOpen();
    channel.onmessage = (e) => this.onData(e.data as string | ArrayBuffer);
  }
}
