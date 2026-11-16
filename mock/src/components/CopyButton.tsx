import { IconCopy, IconLink } from "@tabler/icons-react";

type Props = {
  text: string;
  label: string;
  small?: boolean;
  link?: boolean;
};

// コピーはどこでもこのアイコンボタンで行う。label は何をコピーするか（読み上げと吹き出しに出る）。
// link はリンクを写すときの見た目（鎖のアイコン）。
export function CopyButton({ text, label, small = false, link = false }: Props)
{
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="shrink-0 rounded-md border border-line bg-panel p-1.5 text-sub"
      onClick={() => {
        void navigator.clipboard.writeText(text);
      }}
    >
      {(link ? <IconLink size={(small ? 14 : 16)} /> : <IconCopy size={(small ? 14 : 16)} />)}
    </button>
  );
}
