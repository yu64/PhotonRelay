import { IconCopy } from "@tabler/icons-react";
import { ICON_BUTTON_CLASS } from "@/ui/style";

interface Props
{
  readonly text: string;
  // 何をコピーするか（読み上げと吹き出しに出る）。
  readonly label: string;
  readonly isSmall?: boolean;
}

// コピーはどこでもこのアイコンボタンで行う。
export function CopyButton({ text, label, isSmall = false }: Props)
{
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={ICON_BUTTON_CLASS}
      onClick={() => {
        void navigator.clipboard.writeText(text);
      }}
    >
      <IconCopy size={(isSmall ? 14 : 16)} />
    </button>
  );
}
