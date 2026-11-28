import type { RefObject } from "react";
import { IconMaximize } from "@tabler/icons-react";
import { buttonClass } from "@/ui/style";

interface Props
{
  // 全画面にする欄（Stage）。
  readonly target: RefObject<HTMLDivElement | null>;
  readonly disabled: boolean;
  // 全画面にできなかったわけ。できたら null。
  readonly onError: (message: string | null) => void;
}

// 古い Safari（iPad など）は、頭に webkit が付いた名前だけを持つ。Promise は返さない。
interface WebkitFullscreenElement
{
  readonly webkitRequestFullscreen?: () => void;
}

const UNSUPPORTED_MESSAGE = "この端末では全画面にできません。このまま読み取ってください";
const REJECTED_MESSAGE = "全画面にできませんでした";

// 2次元コードの欄を全画面にするボタン。
// iPhone の Safari は div を全画面にできない。ボタンは消さずに残し、押したときにわけを出す
// （ボタンを消すと、ほかの部品の位置がずれる。押せなくするだけでは、なぜかが分からない）。
export function FullscreenButton({ target, disabled, onError }: Props)
{
  return (
    <button
      type="button"
      disabled={disabled}
      className={buttonClass("secondary")}
      onClick={() => {
        void enterFullscreen(target.current).then(onError);
      }}
    >
      <IconMaximize size={16} />
      全画面
    </button>
  );
}

// 使える方で全画面にする。できなかったら、そのわけを返す。
async function enterFullscreen(element: HTMLDivElement | null): Promise<string | null>
{
  if(element == null)
  {
    return null;
  }
  const webkitRequest = (element as WebkitFullscreenElement).webkitRequestFullscreen;
  try
  {
    if(typeof element.requestFullscreen === "function")
    {
      await element.requestFullscreen();
      return null;
    }
    if(typeof webkitRequest === "function")
    {
      webkitRequest.call(element);
      return null;
    }
  }
  catch
  {
    // 操作から呼んでいない、iframe の中で許されていない、など。
    return REJECTED_MESSAGE;
  }
  return UNSUPPORTED_MESSAGE;
}
