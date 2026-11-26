import type { SvgImage } from "photon";

interface Props
{
  readonly sheet: readonly SvgImage[];
}

// 今出している2次元コードを格子に並べる。白地にして、暗い画面でも読めるようにする。
// markup は CodeFormat.draw が作ったもので、送る中身の文字を含まないので、そのまま DOM に入れる。
export function CodeSheet({ sheet }: Props)
{
  const columns = Math.ceil(Math.sqrt(sheet.length));
  return (
    <div
      className={"grid h-full content-center gap-[clamp(6px,3vw,20px)] bg-white"
        + " p-[clamp(8px,3vw,20px)]"}
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {sheet.map((image, i) => (
        <div
          key={i}
          className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: image.markup }}
        />
      ))}
    </div>
  );
}
