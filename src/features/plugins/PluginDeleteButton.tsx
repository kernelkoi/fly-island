import { useState } from "react";
import { Trash2 } from "lucide-react";
import { runPluginAction, type PluginSession } from "./api";
import { pluginFailureDetail } from "./errors";
import { deletePrefix } from "./pluginDetailPayload";
import { PluginTooltips } from "./PluginTooltips";
import { useTranslation } from "../../i18n";
import "./PluginDeleteButton.css";

/**
 * The row's delete button: unlike the check, which closes the task for today and keeps its row,
 * this one removes the task from the provider outright. Only rows that declared the `delete.`
 * namespace get it — an older plugin build keeps plain rows without a door to destruction.
 *
 * A failed delete keeps the row and says why inline, like every other write on this page.
 */
export function PluginDeleteButton({ pluginId, session, onError, onDeleted }: {
  pluginId: string;
  session: PluginSession;
  onError: (error: string | null) => void;
  /** Runs once the provider confirmed: the popup closes itself, a row simply stops being published. */
  onDeleted?: () => void;
}) {
  const t = useTranslation().plugins;
  const [pending, setPending] = useState(false);
  const prefix = deletePrefix(session);
  if (!prefix) return null;
  return (
    <PluginTooltips>
      <button
        className="plugin-tasks__delete"
        type="button"
        disabled={pending}
        aria-label={t.deleteTask(session.title)}
        data-tip={t.deleteTask(session.title)}
        onClick={() => {
          if (pending) return;
          setPending(true);
          onError(null);
          // The prefix already ends at the row's ids, and the ids are the whole suffix: unlike
          // the save or due namespaces, nothing follows the task id in a delete.
          void runPluginAction(pluginId, `delete.${session.id.replace(":", ".")}`)
            .then(() => onDeleted?.())
            .catch((error) => onError(pluginFailureDetail(error, t) ?? String(error)))
            .finally(() => setPending(false));
        }}
      >
        <Trash2 size={13} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </PluginTooltips>
  );
}
