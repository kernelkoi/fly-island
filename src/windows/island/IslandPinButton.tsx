import { Pin, PinOff } from "lucide-react";
import { useTranslation } from "../../i18n";

/** The header's pin: keeps the island above other windows, and its pressed state says so. */
export function IslandPinButton({ pinned, onTogglePin }: { pinned: boolean; onTogglePin: () => void }) {
  const t = useTranslation();
  const Icon = pinned ? Pin : PinOff;
  return (
    <button className={`icon-button island-pin-button${pinned ? " island-pin-button--active" : ""}`} type="button"
      aria-label={pinned ? t.clipboard.unpinWindow : t.clipboard.pinWindow} aria-pressed={pinned}
      onClick={(event) => { event.stopPropagation(); onTogglePin(); }}>
      <Icon size={16} strokeWidth={1.5} absoluteStrokeWidth aria-hidden="true" />
    </button>
  );
}