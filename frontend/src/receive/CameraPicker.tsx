import { useState } from "react";
import { IconCheck, IconChevronDown } from "@tabler/icons-react";
import { HOVER_CLASS, PRESSABLE_CLASS } from "@/ui/style";

interface Props
{
  readonly devices: readonly MediaDeviceInfo[];
  // 選んでいるカメラ。null なら、ブラウザが選んだもの（背面を頼んでいる）。
  readonly deviceId: string | null;
  // 今映しているカメラ。選んでいなくても、これの名前を出す。
  readonly activeDeviceId: string | null;
  readonly onChange: (deviceId: string) => void;
}

// カメラ名はブラウザが返すものをそのまま出す（言い換えるとレンズの区別が消える）。
// 1台しかなければ選ぶ必要がないので、名前を出すだけにする。
export function CameraPicker({ devices, deviceId, activeDeviceId, onChange }: Props)
{
  const [isOpen, setOpen] = useState(false);
  const currentId = deviceId ?? activeDeviceId;
  // 1台だけなら、それを映している。
  const currentIndex = (
    devices.length === 1
      ? 0
      : devices.findIndex((device) => device.deviceId === currentId)
  );
  const name = (currentIndex < 0 ? "カメラを選ぶ" : toName(devices[currentIndex], currentIndex));
  if(devices.length === 0)
  {
    return <span className="text-xs text-mute">受信を始めると選べます</span>;
  }
  if(devices.length === 1)
  {
    return (
      <span className="inline-block max-w-56 truncate rounded-md border border-line px-2 py-1 text-xs text-sub">
        {name}
      </span>
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title={name}
        className={`inline-flex max-w-56 items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-xs text-sub enabled:hover:text-ink ${HOVER_CLASS} ${PRESSABLE_CLASS}`}
        onClick={() => setOpen(!isOpen)}
      >
        <span className="truncate">{name}</span>
        <IconChevronDown
          size={14}
          className="shrink-0"
        />
      </button>
      {isOpen && (
        <ul
          role="listbox"
          className="absolute left-0 z-10 mt-1 min-w-full rounded-lg border border-line bg-page py-1 text-sm shadow-lg"
        >
          {devices.map((device, i) => (
            <li
              key={device.deviceId}
              role="option"
              aria-selected={device.deviceId === currentId}
            >
              <button
                type="button"
                className={`flex w-full items-center gap-2 whitespace-nowrap px-3 py-1.5 text-left ${HOVER_CLASS} ${PRESSABLE_CLASS}`}
                onClick={() => {
                  onChange(device.deviceId);
                  setOpen(false);
                }}
              >
                <IconCheck
                  size={14}
                  className={(device.deviceId === currentId ? "text-accent" : "invisible")}
                />
                {toName(device, i)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// 名前が取れないときは、何番目のカメラかを出す。
function toName(device: MediaDeviceInfo, index: number): string
{
  return (device.label === "" ? `カメラ ${index + 1}` : device.label);
}
