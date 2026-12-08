import { X } from "lucide-react";
import { useTranslation } from "../../i18n";
import type { MessageSource } from "./messagePreview";
import "./MessagePreviewDismiss.css";

/** Closes the collapsed preview beside the island's open button; the message stays unread. */
export function MessagePreviewDismiss({ source, onDismiss }: { source: MessageSource; onDismiss: () => void }) {
  const t = useTranslation();
  const label = t.messages.noticeDismiss(t.messages.sourceLabels[source]);
  return (
    <button className="island-message-dismiss" type="button" aria-label={label} title={label}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); onDismiss(); }}>
      <X size={13} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
