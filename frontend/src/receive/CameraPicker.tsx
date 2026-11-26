import { CHIP_CLASS, HOVER_CLASS, PRESSABLE_CLASS } from "@/ui/style";

interface Props
{
  // 選ぶ欄に付ける id。画面の「カメラ」の小見出しから htmlFor で指し、読み上げの名前にする。
  readonly id: string;
  readonly devices: readonly MediaDeviceInfo[];
  // 選んでいるカメラ。null なら、ブラウザが選んだもの（背面を頼んでいる）。
  readonly deviceId: string | null;
  // 今映しているカメラ。選んでいなくても、これの名前を出す。
  readonly activeDeviceId: string | null;
  readonly onChange: (deviceId: string) => void;
}

// 選ぶ欄の見た目。札と同じ形にし、押せるものの反応を付ける。
const SELECT_CLASS = `max-w-56 truncate ${CHIP_CLASS} enabled:hover:text-ink`
  + ` ${HOVER_CLASS} ${PRESSABLE_CLASS}`;

// どのカメラにも当たらないときに出す、選べない1行目の値。
const PLACEHOLDER_VALUE = "";

// カメラ名はブラウザが返すものをそのまま出す（言い換えるとレンズの区別が消える）。
// 選ぶのはブラウザの select にする（キーボードや読み上げ、スマホの選び方をブラウザに任せる）。
// 1台しかなければ選ぶ必要がないので、名前を出すだけにする。
export function CameraPicker({ id, devices, deviceId, activeDeviceId, onChange }: Props)
{
  const currentId = deviceId ?? activeDeviceId;
  if(devices.length === 0)
  {
    return <span className="text-xs text-mute">受信を始めると選べます</span>;
  }
  if(devices.length === 1)
  {
    // 1台だけなら、それを映している。
    return (
      <span className={`inline-block max-w-56 truncate ${CHIP_CLASS}`}>
        {toName(devices[0], 0)}
      </span>
    );
  }
  const isMatched = devices.some((device) => device.deviceId === currentId);
  return (
    <select
      id={id}
      value={(isMatched && currentId != null ? currentId : PLACEHOLDER_VALUE)}
      className={SELECT_CLASS}
      onChange={(event) => onChange(event.target.value)}
    >
      {!isMatched && (
        <option
          value={PLACEHOLDER_VALUE}
          disabled
        >
          カメラを選ぶ
        </option>
      )}
      {devices.map((device, i) => (
        <option
          key={device.deviceId}
          value={device.deviceId}
        >
          {toName(device, i)}
        </option>
      ))}
    </select>
  );
}

// 名前が取れないときは、何番目のカメラかを出す。
function toName(device: MediaDeviceInfo, index: number): string
{
  return (device.label === "" ? `カメラ ${index + 1}` : device.label);
}
