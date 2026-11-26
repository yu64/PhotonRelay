import { useEffect, useMemo, useState } from "react";
import * as Photon from "photon";
import type { SvgImage } from "photon";
import { useCodeFormat } from "@/code/CodeFormatContext";
import { BOOT_FORMAT } from "@/boot/BootFormat";

// stage-0 は1コマずつカメラの絵を読むので、1枚ずつ、ゆっくり切り替える。
const BOOT_INTERVAL = 300;

export interface BootSenderState
{
  // 今出している QR（止めているあいだは空）。
  readonly sheet: readonly SvgImage[];
  // 何周目か（1 から）。まだ1枚も出していなければ 0。
  readonly lap: number;
  // 今の周の進み具合（0〜1）。
  readonly ratio: number;
}

// stage-1 の本体を、番号付きの QR で番号の順に繰り返し出す。
// 噴水符号と違って番号の順に回るので、送る側でも何周目かが分かる。
// 止めてまた始めると、続きから出す（受信側の集めかけはそのまま使える）。
// bundle は参照で比べるので、同じものを保って渡す。
export function useBootSender(bundle: Uint8Array, isRunning: boolean): BootSenderState
{
  const codeFormat = useCodeFormat();
  const { sheet } = Photon.useSender(bundle, BOOT_FORMAT, {
    codeFormat,
    sheetSize: 1,
    interval: BOOT_INTERVAL,
    isRunning,
  });
  const total = useMemo(
    () => BOOT_FORMAT.envelope.split(bundle, BOOT_FORMAT.type).completeCount,
    [bundle]
  );
  // これまでに出した QR の数。絵が切り替わるたびに数える。
  const [shownCount, setShownCount] = useState(0);
  useEffect(() => {
    if(sheet.length > 0)
    {
      setShownCount((count) => count + 1);
    }
  }, [sheet]);
  if(shownCount === 0)
  {
    return { sheet, lap: 0, ratio: 0 };
  }
  // 出し終えた数で数える。total 枚目を出したところで、その周が満ちる。
  const lap = Math.floor((shownCount - 1) / total) + 1;
  const ratio = (shownCount - (lap - 1) * total) / total;
  return { sheet, lap, ratio };
}
