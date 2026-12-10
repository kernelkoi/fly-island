use super::*;
use crate::win32::uia_list::ListRow;

fn muted_group(summary: &str) -> Vec<Conversation> {
    vec![conversations::parse_row(ListRow {
        key: "group".into(),
        name: format!("测试群\n{summary}\n12:30\n消息免打扰"),
        selected: false,
    })
    .unwrap()]
}

const QUIET_MESSAGE: &str = "[2条] 新消息";

fn after_muted_poll() -> (ReadSchedule, Instant) {
    let now = Instant::now();
    let mut schedule = ReadSchedule::new(now);
    schedule.sampled(ReadTrigger::Poll, Some(muted_group("[1条] 旧消息")), now);
    let updated = now + BACKGROUND_POLL;
    assert!(schedule
        .sampled(
            schedule.next(updated).unwrap(),
            Some(muted_group(QUIET_MESSAGE)),
            updated,
        )
        .is_none());
    (schedule, updated)
}

#[test]
fn a_poll_before_the_flash_preserves_muted_change_evidence() {
    let (mut schedule, updated) = after_muted_poll();
    schedule.attention(updated);
    let mut due = updated + SETTLE;
    while let Some(trigger) = schedule.next(due) {
        assert!(schedule
            .sampled(trigger, Some(muted_group(QUIET_MESSAGE)), due)
            .is_none());
        due += RETRY;
    }
}

#[test]
fn a_mention_on_flash_retry_is_not_hidden_by_an_earlier_muted_change() {
    let (mut schedule, updated) = after_muted_poll();
    schedule.attention(updated);
    let first = updated + SETTLE;
    assert!(schedule
        .sampled(
            schedule.next(first).unwrap(),
            Some(muted_group(QUIET_MESSAGE)),
            first,
        )
        .is_none());
    let retry = first + RETRY;
    let messages = schedule
        .sampled(
            schedule.next(retry).unwrap(),
            Some(muted_group("[2条] [有人@我] 请查收")),
            retry,
        )
        .unwrap();
    assert_eq!(messages.len(), 1);
    assert_eq!(messages[0].body, "[有人@我] 请查收");
}

#[test]
fn an_expired_muted_change_does_not_hide_an_unexplained_flash() {
    let (mut schedule, updated) = after_muted_poll();
    let unchanged = updated + BACKGROUND_POLL;
    schedule.sampled(
        schedule.next(unchanged).unwrap(),
        Some(muted_group(QUIET_MESSAGE)),
        unchanged,
    );
    let flash = updated + RECENT_CHANGE_WINDOW;
    schedule.attention(flash);
    let mut due = flash + SETTLE;
    for _ in 1..READ_ATTEMPTS {
        assert!(schedule
            .sampled(
                schedule.next(due).unwrap(),
                Some(muted_group(QUIET_MESSAGE)),
                due,
            )
            .is_none());
        due += RETRY;
    }
    assert_eq!(
        schedule.sampled(
            schedule.next(due).unwrap(),
            Some(muted_group(QUIET_MESSAGE)),
            due,
        ),
        Some(Vec::new())
    );
}
