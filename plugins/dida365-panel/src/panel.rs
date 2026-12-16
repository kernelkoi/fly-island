//! Builds the API 1 panel payload. Stock panels have at most 16 display-only rows and four
//! manifest-declared actions, so this page summarizes open tasks and offers sync/test buttons.

use crate::model::Task;
use chrono::{Datelike, Local, NaiveDate, TimeZone};
use fly_island_plugin_sdk::{json, Value};

const MAX_ROWS: usize = 16;
const MAX_TITLE_CHARS: usize = 120;
const MAX_DETAIL_CHARS: usize = 160;
const MONTHS_EN: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/// Manifest-declared panel actions; the first is the primary button.
pub(crate) const ACTIONS: [&str; 2] = ["sync", "test"];

#[derive(Clone, Copy)]
pub(crate) enum Lang {
    Zh,
    En,
}

impl Lang {
    pub(crate) fn from_settings(settings: &Value) -> Self {
        if settings["language"].as_str() == Some("en") { Self::En } else { Self::Zh }
    }

    fn text(self, zh: &'static str, en: &'static str) -> &'static str {
        match self {
            Self::Zh => zh,
            Self::En => en,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Bucket {
    Overdue,
    Today,
    Future,
    Undated,
}

fn bucket_of(task: &Task, today: NaiveDate, now: i64) -> Bucket {
    let Some(date) = task.due_date else { return Bucket::Undated; };
    if task.due_at.is_some_and(|at| at < now) || date < today {
        Bucket::Overdue
    } else if date == today {
        Bucket::Today
    } else {
        Bucket::Future
    }
}

fn local_today(now_ms: i64) -> NaiveDate {
    Local.timestamp_millis_opt(now_ms).single()
        .map_or_else(|| Local::now().date_naive(), |at| at.date_naive())
}

fn local_hhmm(ms: i64) -> Option<String> {
    Local.timestamp_millis_opt(ms).single().map(|at| at.format("%H:%M").to_string())
}

fn local_midnight(date: NaiveDate) -> i64 {
    let Some(naive) = date.and_hms_opt(0, 0, 0) else { return i64::MAX; };
    Local.from_local_datetime(&naive).single().map_or(i64::MAX, |at| at.timestamp_millis())
}

fn due_key(task: &Task) -> i64 {
    task.due_at.or_else(|| task.due_date.map(local_midnight)).unwrap_or(i64::MAX)
}

fn sorted_tasks(tasks: &[Task], today: NaiveDate, now: i64) -> Vec<&Task> {
    let mut sorted: Vec<&Task> = tasks.iter().collect();
    sorted.sort_by(|a, b| {
        bucket_of(a, today, now)
            .cmp(&bucket_of(b, today, now))
            .then_with(|| due_key(a).cmp(&due_key(b)))
            .then_with(|| a.title.cmp(&b.title))
            .then_with(|| a.key.cmp(&b.key))
    });
    sorted
}

fn headline(lang: Lang, tasks: &[Task], today: NaiveDate, now: i64) -> String {
    if tasks.is_empty() {
        return lang.text("没有未完成任务", "No open tasks").to_owned();
    }
    let overdue = tasks.iter().filter(|task| bucket_of(task, today, now) == Bucket::Overdue).count();
    let today_count = tasks.iter().filter(|task| bucket_of(task, today, now) == Bucket::Today).count();
    match (lang, overdue, today_count) {
        (Lang::Zh, 0, 0) => format!("共 {} 个未完成", tasks.len()),
        (Lang::En, 0, 0) => format!("{} open {}", tasks.len(), if tasks.len() == 1 { "task" } else { "tasks" }),
        (Lang::Zh, o, 0) => format!("{o} 个逾期"),
        (Lang::Zh, 0, t) => format!("今天 {t} 个"),
        (Lang::Zh, o, t) => format!("{o} 个逾期 · 今天 {t} 个"),
        (Lang::En, o, 0) => format!("{o} overdue"),
        (Lang::En, 0, t) => format!("{t} due today"),
        (Lang::En, o, t) => format!("{o} overdue · {t} due today"),
    }
}

fn note_text(lang: Lang, total: usize, failed_lists: usize, synced_at: i64) -> String {
    let mut parts = Vec::new();
    let time = local_hhmm(synced_at).unwrap_or_default();
    match lang {
        Lang::Zh => {
            if !time.is_empty() { parts.push(format!("上次同步 {time}")); }
            if total > MAX_ROWS { parts.push(format!("共 {total} 个未完成，显示前 {MAX_ROWS} 个")); }
            if failed_lists > 0 { parts.push(format!("{failed_lists} 个清单读取失败")); }
        }
        Lang::En => {
            if !time.is_empty() { parts.push(format!("Last synced {time}")); }
            if total > MAX_ROWS { parts.push(format!("{total} open, showing first {MAX_ROWS}")); }
            if failed_lists > 0 {
                parts.push(format!("{failed_lists} {} could not be read", if failed_lists == 1 { "list" } else { "lists" }));
            }
        }
    }
    parts.join(" · ")
}

fn date_label(lang: Lang, date: NaiveDate, today: NaiveDate) -> String {
    if today.succ_opt() == Some(date) {
        return lang.text("明天", "Tomorrow").to_owned();
    }
    let same_year = date.year() == today.year();
    match lang {
        Lang::Zh if same_year => format!("{}月{}日", date.month(), date.day()),
        Lang::Zh => format!("{}年{}月{}日", date.year(), date.month(), date.day()),
        Lang::En => {
            let month = MONTHS_EN.get(date.month0() as usize).copied().unwrap_or("");
            if same_year { format!("{month} {}", date.day()) } else { format!("{month} {}, {}", date.day(), date.year()) }
        }
    }
}

fn due_label(lang: Lang, task: &Task, today: NaiveDate, now: i64) -> String {
    match bucket_of(task, today, now) {
        Bucket::Overdue => {
            let days = task.due_date.map_or(0, |date| (today - date).num_days());
            if days >= 1 {
                match lang {
                    Lang::Zh => format!("已逾期 {days} 天"),
                    Lang::En if days == 1 => "Overdue 1 day".to_owned(),
                    Lang::En => format!("Overdue {days} days"),
                }
            } else {
                lang.text("已过期", "Overdue").to_owned()
            }
        }
        Bucket::Today => match task.due_at.and_then(local_hhmm) {
            Some(time) => match lang {
                Lang::Zh => format!("今天 {time}"),
                Lang::En => format!("Today {time}"),
            },
            None => lang.text("今天", "Today").to_owned(),
        },
        Bucket::Future => {
            let Some(date) = task.due_date else { return lang.text("无日期", "No date").to_owned(); };
            let day = date_label(lang, date, today);
            match task.due_at.and_then(local_hhmm) {
                Some(time) => format!("{day} {time}"),
                None => day,
            }
        }
        Bucket::Undated => lang.text("无日期", "No date").to_owned(),
    }
}

fn clip(text: &str, max_chars: usize) -> String {
    // The host rejects NUL in panel text; other control characters collapse with whitespace.
    let cleaned: String = text.chars().map(|ch| if ch.is_control() { ' ' } else { ch }).collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.chars().count() <= max_chars {
        return cleaned;
    }
    let mut clipped: String = cleaned.chars().take(max_chars.saturating_sub(1)).collect();
    clipped.push('…');
    clipped
}

fn list_label(lang: Lang, task: &Task) -> String {
    if task.inbox {
        lang.text("收件箱", "Inbox").to_owned()
    } else if task.list.is_empty() {
        "TickTick".to_owned()
    } else {
        task.list.clone()
    }
}

fn row(lang: Lang, task: &Task, today: NaiveDate, now: i64) -> Value {
    let bucket = bucket_of(task, today, now);
    let tone = match bucket {
        Bucket::Overdue => "danger",
        Bucket::Today => "warning",
        Bucket::Future | Bucket::Undated => "normal",
    };
    // A ticking countdown belongs to today's timed tasks; later days already show their date.
    let countdown = (bucket == Bucket::Today).then_some(task.due_at).flatten().filter(|at| *at > now);
    let title = if task.title.trim().is_empty() {
        lang.text("未命名任务", "Untitled task").to_owned()
    } else {
        clip(&task.title, MAX_TITLE_CHARS)
    };
    let detail = format!("{} · {}", due_label(lang, task, today, now), clip(&list_label(lang, task), 40));
    json!({
        "id": task.key,
        "title": title,
        "detail": clip(&detail, MAX_DETAIL_CHARS),
        "percent": Value::Null,
        "countdownTo": countdown,
        "tone": tone,
    })
}

pub(crate) fn snapshot(lang: Lang, tasks: &[Task], now: i64, failed_lists: usize) -> Value {
    let today = local_today(now);
    let sorted = sorted_tasks(tasks, today, now);
    let rows: Vec<Value> = sorted.iter().take(MAX_ROWS).map(|task| row(lang, task, today, now)).collect();
    json!({"panel": {
        "headline": headline(lang, tasks, today, now),
        "note": note_text(lang, tasks.len(), failed_lists, now),
        "rows": rows,
        "actions": ACTIONS,
        "attention": false,
    }})
}

pub(crate) fn disconnected(lang: Lang) -> Value {
    json!({"panel": {
        "headline": lang.text("未连接滴答清单", "TickTick is not connected"),
        "note": lang.text("在插件设置中填写 API 口令后即可同步", "Add your API token in the plugin settings to sync"),
        "rows": [],
        "actions": [],
        "attention": false,
    }})
}

pub(crate) fn unreachable(lang: Lang) -> Value {
    json!({"panel": {
        "headline": lang.text("无法连接滴答清单", "Can't reach TickTick"),
        "note": lang.text("请检查网络或 API 口令后重试", "Check the network or API token, then try again"),
        "rows": [],
        "actions": ACTIONS,
        "attention": false,
    }})
}

/// Keeps the last successful rows visible and replaces the note with a stale warning.
pub(crate) fn stale(lang: Lang, mut previous: Value, synced_at: Option<i64>) -> Value {
    let message = match (lang, synced_at.and_then(local_hhmm)) {
        (Lang::Zh, Some(time)) => format!("刷新失败，显示 {time} 的同步结果"),
        (Lang::Zh, None) => "刷新失败，显示上次同步结果".to_owned(),
        (Lang::En, Some(time)) => format!("Refresh failed; showing results from {time}"),
        (Lang::En, None) => "Refresh failed; showing the last synced results".to_owned(),
    };
    if let Some(panel) = previous.get_mut("panel").and_then(Value::as_object_mut) {
        panel.insert("note".to_owned(), Value::String(message));
    }
    previous
}
