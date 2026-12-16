import type { MailController } from "../../features/messages/mail/MailPanel";
import { isOfficeSource, type MessagePreview, type MessageSource } from "../../features/messages/messagePreview";
import { openOfficeClient } from "../../features/messages/office-im/useOfficeIm";
import type { QQNotificationsController } from "../../features/messages/qq-notifications/QQNotifications";
import type { TelegramNotificationsController } from "../../features/messages/telegram/useTelegramNotifications";
import type { WeChatRemindersController } from "../../features/messages/wechat/WeChatReminders";

type PreviewOpeners = {
  qqNotifications: QQNotificationsController;
  wechatReminders: WeChatRemindersController;
  qqMail: MailController;
  telegram?: TelegramNotificationsController;
  /** Falls back to the messages page when a source cannot be opened in place. */
  onOpenMessages: (source: MessageSource) => void;
};

/**
 * Opens the previewed message where it lives: the mail reader, or QQ / WeChat / Telegram / an
 * office client. A source that cannot be opened in place falls back to the messages page.
 */
export function openPreviewSource(shown: MessagePreview, { qqNotifications, wechatReminders, qqMail, telegram, onOpenMessages }: PreviewOpeners) {
  const source = shown.source;
  if (source === "plugin") { onOpenMessages(source); return; }
  if (source === "telegram") {
    if (telegram && shown.telegramId) {
      void telegram.openNotice(shown.telegramId).then((opened) => {
        if (!opened) onOpenMessages(source);
      });
    }
    return;
  }
  if (isOfficeSource(source)) {
    void openOfficeClient(source).catch(() => onOpenMessages(source));
    return;
  }
  if (source === "qqMail" && qqMail.preview) {
    onOpenMessages("qqMail");
    void qqMail.readMail(qqMail.preview, qqMail.previewAccount);
    return;
  }
  const opening = source === "qq"
    ? qqNotifications.openQQ(shown.title)
    : wechatReminders.openWeChat(shown.wechatMessageId);
  void opening.then((opened) => {
    if (opened === false) onOpenMessages(source);
  });
}
