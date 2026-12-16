use std::{collections::BTreeMap, future::Future, path::{Path, PathBuf}, sync::{Arc, Mutex, PoisonError}};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::Emitter;
use super::{download, index_signature, jobs::{self, Job, Jobs, Phase}, manifest::Manifest, packages::{self, IndexEntry}, process::{self, Worker}, protocol::Contributions, storage::{self, Installed, Registry}};

pub const EVENT: &str = "plugins-changed";
const DEFAULT_INDEX: &str = "https://github.com/flyl1u/fly-island/releases/download/plugins-channel/plugins-index.json";

#[derive(Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Live {
    pub status: String,
    /// All secret settings have a value; the values themselves never cross to the UI.
    pub settings_configured: bool,
    /// A masked preview of each stored secret, so the settings row can show which key is in use.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub settings_previews: BTreeMap<String, String>,
    #[serde(flatten)]
    pub data: Contributions,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot { pub registry: Registry, pub live: BTreeMap<String, Live> }

pub struct Host {
    enabled: bool,
    approved: Option<Vec<String>>,
    device_battery: Mutex<Option<Arc<crate::device_battery::DevicePackage>>>,
    pub root: PathBuf,
    pub registry: Mutex<Registry>,
    pub workers: Mutex<BTreeMap<String, Worker>>,
    pub live: Arc<Mutex<BTreeMap<String, Live>>>,
    pub operation: tokio::sync::Mutex<()>,
    pub jobs: Jobs,
    pub limits: download::Limits,
    index_public_key: Option<String>,
    app: Option<tauri::AppHandle>,
}

impl Host {
    pub fn new(root: PathBuf, app: Option<tauri::AppHandle>, enabled: bool) -> Result<Self, String> {
        let registry = if enabled {
            std::fs::create_dir_all(root.join("plugins")).map_err(|e| e.to_string())?;
            std::fs::create_dir_all(root.join("plugin-logs")).map_err(|e| e.to_string())?;
            storage::load(&root)
        } else { Registry::default() };
        let index_public_key = app.as_ref().and_then(index_signature::public_key);
        Ok(Self { enabled, approved: None, device_battery: Mutex::new(None), root, registry: Mutex::new(registry), workers: Mutex::new(Default::default()), live: Arc::new(Mutex::new(Default::default())), operation: tokio::sync::Mutex::new(()), jobs: Jobs::new(app.clone()), limits: Default::default(), index_public_key, app })
    }

    pub fn market(root: PathBuf, app: Option<tauri::AppHandle>) -> Result<Self, String> {
        let mut host = Self::new(root, app, true)?;
        host.approved = Some(serde_json::from_str(include_str!("../../../plugins/market-packages.json")).map_err(|error| error.to_string())?);
        Ok(host)
    }

    #[cfg(test)]
    pub(super) fn with_index_public_key(mut self, key: String) -> Self {
        self.index_public_key = Some(key);
        self
    }

    pub fn allows_development(&self) -> bool { self.enabled && self.approved.is_none() }

    fn allows(&self, id: &str) -> bool {
        self.enabled && self.approved.as_ref().is_none_or(|ids| ids.iter().any(|approved| approved == id))
    }

    pub fn public_snapshot(&self) -> Snapshot {
        let mut snapshot = self.snapshot();
        snapshot.registry.installed.retain(|id, plugin| {
            self.allows(id) && (!plugin.development || self.allows_development())
        });
        if !self.allows_development() {
            snapshot.registry.developer_mode = false;
            snapshot.registry.index_url.clear();
        }
        snapshot.live.retain(|id, _| snapshot.registry.installed.contains_key(id));
        snapshot
    }

    pub fn snapshot(&self) -> Snapshot {
        let registry = self.registry.lock().unwrap_or_else(PoisonError::into_inner).clone();
        let mut live = self.live.lock().unwrap_or_else(PoisonError::into_inner).clone();
        if let Some((headline, note)) = self.app.as_ref().and_then(crate::eye_care::failure_notice) {
            if let Some(panel) = live.get_mut("eye-care").and_then(|value| value.data.panel.as_mut()) {
                panel.headline = headline.into();
                panel.note = Some(note.into());
            }
        }
        Snapshot { registry, live }
    }

    pub fn notify(&self) { if let Some(app) = &self.app { let _ = app.emit(EVENT, ()); } }

    fn installed_for_runtime(&self, id: &str) -> Result<Installed, String> {
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let registry = self.registry.lock().map_err(|error| error.to_string())?;
        let p = registry.installed.get(id).ok_or("Plugin not installed")?;
        if !p.enabled || (p.development && (!self.allows_development() || !registry.developer_mode)) {
            return Err("Plugin is disabled".into());
        }
        Ok(p.clone())
    }

    pub fn start(&self, id: &str) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        let p = self.installed_for_runtime(id)?;
        let actual = Manifest::read(&p.directory.join("fly-island-plugin.json"))?;
        if !p.development && p.directory != self.root.join("plugins").join(id) { return Err("Unsafe plugin directory".into()); }
        let unchanged = actual.id == id
            && serde_json::to_value(&actual).map_err(|e| e.to_string())? == serde_json::to_value(&p.manifest).map_err(|e| e.to_string())?;
        let p = if unchanged { p } else {
            if !p.development || actual.id != id { return Err("Plugin manifest changed; reload or reinstall it".into()); }
            // A development plugin owns its manifest: the directory is the source of truth, so a
            // rebuilt plugin adopts what is on disk instead of demanding an uninstall (which would
            // wipe its credentials). Kept settings survive; new ones fall back to their defaults.
            let updated = storage::Installed { manifest: actual.clone(), settings: storage::upgrade_settings(Some(&p), &actual), ..p.clone() };
            let mut next = self.snapshot().registry;
            let entry = next.installed.get_mut(id).ok_or("Plugin not installed")?;
            *entry = updated.clone();
            self.persist(next)?;
            updated
        };
        if id == "device-battery" && !p.development {
            let package = crate::device_battery::DevicePackage::new(self.device_battery_directory(&p)?)?;
            *self.device_battery.lock().map_err(|error| error.to_string())? = Some(Arc::new(package));
            self.live.lock().map_err(|error| error.to_string())?.insert(id.into(), Live { status: "running".into(), data: Contributions::default(), ..Default::default() });
            self.notify();
            return Ok(());
        }
        let mut settings = storage::runtime_settings(&p)?;
        // Reserved host capability: the plugin may name lists it could not read, and this host
        // will carry their last confirmed rows itself. Not a user setting and never persisted.
        settings["_host-failed-task-lists"] = json!(true);
        settings["_host-task-actions-v2"] = json!(true);
        // Reserved host capability: a new task may be created without a due date (`create.none.`).
        settings["_host-task-actions-v3"] = json!(true);
        // Reserved host capability: the plugin may publish the task lists themselves (including
        // empty ones) and the action namespaces that create, rename and delete them.
        settings["_host-task-lists"] = json!(true);
        // Reserved host capability: the plugin may publish folders and lists' folder membership so
        // the page groups lists under folders; older hosts reject a publish carrying the keys.
        settings["_host-task-groups"] = json!(true);
        // Reserved host capability: the plugin may manage folders and move lists into them. Older
        // hosts cap the published list-action namespaces at three and would reject the snapshot.
        settings["_host-list-folders"] = json!(true);
        // Reserved host capability: a row may declare a ninth action namespace for moving the
        // task to another list; older hosts reject a publish carrying it.
        settings["_host-task-move"] = json!(true);
        // Reserved host capability: a row may declare a tenth namespace for renaming its title;
        // older hosts reject a publish carrying it.
        settings["_host-task-rename"] = json!(true);
        let hosted_breaks = crate::eye_care::supports_host_windows(&p.manifest);
        if hosted_breaks { settings["_host-eye-care-windows"] = json!(true); }
        let break_language_english = settings["language"] == "en";
        let break_session = if hosted_breaks { self.app.as_ref().and_then(crate::eye_care::begin_session) } else { None };
        // "Configured" only asks whether the secret settings hold values, so the UI can tell an
        // unconfigured plugin from a quiet one without ever seeing the secrets themselves.
        let settings_configured = settings.as_object().is_none_or(|map| {
            p.manifest.settings.iter().filter(|s| s.kind == "secret")
                .all(|s| map.get(&s.key).and_then(Value::as_str).is_some_and(|v| !v.trim().is_empty()))
        });
        // Only the masked previews leave the host, never the stored values.
        let settings_previews: BTreeMap<String, String> = settings.as_object().map(|map| {
            p.manifest.settings.iter().filter(|s| s.kind == "secret")
                .filter_map(|s| map.get(&s.key).and_then(Value::as_str)
                    .filter(|value| !value.trim().is_empty())
                    .and_then(|value| storage::mask_secret(value).map(|mask| (s.key.clone(), mask))))
                .collect()
        }).unwrap_or_default();
        let live = self.live.clone();
        let app = self.app.clone();
        let key = id.to_owned();
        let publish = Arc::new(move |data, status: &str| {
            let rest = if hosted_breaks { crate::eye_care::from_publish(&data, status, break_language_english) } else { None };
            // A plugin that publishes the same snapshot again (a countdown that the host
            // ticks itself, an unchanged reading) is not news: no event, no re-render.
            let changed = {
                let mut current = live.lock().unwrap_or_else(PoisonError::into_inner);
                let next = Live { status: status.into(), settings_configured, settings_previews: settings_previews.clone(), data };
                let changed = current.get(&key).is_none_or(|live| *live != next);
                current.insert(key.clone(), next);
                changed
            };
            if changed {
                if let Some(app) = &app {
                    if let Some(session) = break_session { crate::eye_care::publish(app, session, rest); }
                    let _ = app.emit(EVENT, ());
                }
            }
        });
        let worker = Worker::start(p.directory, p.manifest, settings, self.root.join("plugin-logs").join(format!("{id}.log")), publish);
        self.workers.lock().map_err(|e| e.to_string())?.insert(id.into(), worker);
        Ok(())
    }

    pub(crate) fn device_battery(&self) -> Result<Arc<crate::device_battery::DevicePackage>, String> {
        self.device_battery.lock().map_err(|error| error.to_string())?.clone().ok_or("Device battery is disabled".into())
    }

    fn device_battery_directory(&self, plugin: &Installed) -> Result<PathBuf, String> {
        let expected = self.root.join("plugins").join("device-battery");
        if plugin.development || plugin.directory != expected || plugin.manifest.runtime.command != "device-battery-bridge.exe" {
            return Err("Device battery requires the market package".into());
        }
        let directory = expected.canonicalize().map_err(|_| "Device battery package is missing")?;
        let packages = self.root.join("plugins").canonicalize().map_err(|_| "Plugin directory is missing")?;
        if directory.parent() != Some(packages.as_path()) {
            return Err("Unsafe device battery installation path".into());
        }
        Ok(directory)
    }

    pub fn stop(&self, id: &str) {
        if id == "device-battery" {
            let package = self.device_battery.lock().unwrap_or_else(PoisonError::into_inner).take();
            if let Some(package) = package { package.stop(); }
        }
        if id == "eye-care" { if let Some(app) = &self.app { crate::eye_care::end_session(app); } }
        let worker = self.workers.lock().unwrap_or_else(PoisonError::into_inner).remove(id);
        drop(worker);
        self.live.lock().unwrap_or_else(PoisonError::into_inner).remove(id);
        self.notify();
    }

    pub fn shutdown(&self) {
        self.stop("device-battery");
        let workers = std::mem::take(&mut *self.workers.lock().unwrap_or_else(PoisonError::into_inner));
        // Begin every grace period together; slow plugins must not add 3 seconds each on exit.
        for worker in workers.values() { worker.stop(); }
        drop(workers);
        self.live.lock().unwrap_or_else(PoisonError::into_inner).clear();
    }

    pub fn persist(&self, next: Registry) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        storage::save(&self.root, &next)?;
        *self.registry.lock().map_err(|e| e.to_string())? = next;
        self.notify();
        Ok(())
    }

    pub fn source(&self) -> (String, bool) {
        let exe_dir = std::env::current_exe().ok().and_then(|path| path.parent().map(Path::to_path_buf));
        self.source_with(std::env::var("FLY_ISLAND_PLUGINS_INDEX").ok(), exe_dir.as_deref())
    }

    pub(super) fn source_with(&self, env_index: Option<String>, exe_dir: Option<&Path>) -> (String, bool) {
        if !self.allows_development() { return (DEFAULT_INDEX.into(), false); }
        if let Some(url) = env_index.filter(|value| !value.is_empty()) { return (url, true); }
        let manual = {
            let r = self.registry.lock().unwrap_or_else(PoisonError::into_inner);
            (r.developer_mode && !r.index_url.is_empty()).then(|| r.index_url.clone())
        };
        if let Some(url) = manual { return (url, true); }
        if let Some(local) = exe_dir.map(|dir| dir.join("local-plugins").join("plugins-index.json")).filter(|path| path.is_file()) {
            return (local.to_string_lossy().into_owned(), true);
        }
        (DEFAULT_INDEX.into(), false)
    }

    fn failure(&self, id: Option<&str>, code: &str, detail: &str) -> String {
        let scope = id.filter(|id| super::manifest::valid_id(id)).unwrap_or("index");
        process::log_catalog(&self.root.join("plugin-logs/catalog.log"), scope, code, detail, &[]);
        code.into()
    }

    async fn catalog_entries(&self, url: &str, local: bool) -> Result<Vec<IndexEntry>, String> {
        let source = if local { "Development index" } else { "Official index" };
        // Explicit development overrides (including remote HTTPS) are opt-in and unsigned.
        // The official channel must always authenticate its bytes before parsing any entries.
        let bytes = if local {
            download::fetch(url, true, packages::INDEX_LIMIT, self.limits).await
                .map_err(|error| self.failure(None, "plugin_index_unavailable", &format!("{source}: {}", error.detail)))?
        } else {
            index_signature::fetch_verified(url, self.index_public_key.as_deref(), self.limits, &self.root.join("plugin-logs/catalog.log")).await?
        };
        packages::parse_index(&bytes).map_err(|error| self.failure(None, "plugin_index_incompatible", &format!("{source}: {error}")))
    }

    async fn resolved_catalog(&self) -> Result<(Vec<IndexEntry>, bool), String> {
        self.resolve_catalog_with(self.source(), self.catalog_entries(DEFAULT_INDEX, false)).await
    }

    /// The development index may outlive the preview build or worktree that supplied it.
    /// Keep a valid override (even an empty index); on read/parse failure retry the official
    /// channel. Return the actual source's policy with its entries so a fallback never gives
    /// official packages the development download permissions.
    pub(super) async fn resolve_catalog_with(
        &self, (url, local): (String, bool),
        official: impl Future<Output = Result<Vec<IndexEntry>, String>>,
    ) -> Result<(Vec<IndexEntry>, bool), String> {
        if local {
            match self.catalog_entries(&url, true).await {
                Ok(entries) => return Ok((entries, true)),
                Err(code) => {
                    process::log_catalog(&self.root.join("plugin-logs/catalog.log"), "index",
                        "plugin_index_fallback", &format!("{code}; falling back to the official plugin channel"), &[]);
                }
            }
        }
        official.await.map(|entries| (entries, false))
    }

    pub async fn catalog(&self) -> Result<Vec<IndexEntry>, String> {
        if !self.enabled { return Ok(Vec::new()); }
        let (entries, _) = self.resolved_catalog().await?;
        Ok(entries.into_iter()
            .filter(|entry| self.allows(&entry.id) && entry.compatible()).collect())
    }

    /// Downloads, checks and installs one package. A second call for the same plugin returns
    /// at once; the download does not hold `operation`, so other plugins stay usable.
    pub async fn install(&self, id: &str, enable: bool) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let job = self.jobs.begin(id, Phase::Downloading)?;
        let archive = self.root.join("plugins").join(format!(".download-{id}.zip"));
        let token = job.token();
        // Cancelling drops this future wherever it is waiting: the index, a stalled read, the
        // pause before a retry, or another plugin's operation.
        let ready = tokio::select! {
            biased;
            () = token.cancelled() => Err(jobs::CANCELLED.to_owned()),
            ready = async {
                let entry = self.fetch_package(id, &archive, &job).await?;
                let guard = self.operation.lock().await;
                job.begin_install()?;
                Ok((entry, guard))
            } => ready,
        };
        let result = match ready {
            Ok((entry, _guard)) => {
                let applied = self.apply_package(id, &archive, &entry);
                if enable { applied.and_then(|()| self.enable(id, true)) } else { applied }
            }
            Err(error) => Err(error),
        };
        let _ = std::fs::remove_file(&archive);
        job.finish(&result);
        result
    }

    async fn fetch_package(&self, id: &str, archive: &Path, job: &Job<'_>) -> Result<IndexEntry, String> {
        let (entries, local) = self.resolved_catalog().await?;
        let entry = entries.into_iter().find(|entry| entry.id == id)
            .ok_or_else(|| self.failure(Some(id), "plugin_not_listed", "Package is missing from the index"))?;
        if !entry.compatible() {
            return Err(self.failure(Some(id), "plugin_index_incompatible", &format!("Requires Fly Island {}", entry.min_app_version)));
        }
        job.size(entry.size);
        download::package(&entry, local, archive, self.limits, &job.token(), &|received| job.downloaded(received), &|| job.phase(Phase::Verifying)).await
            .map_err(|error| {
                let code = if error.code == download::REFUSED { download::FAILED } else { error.code };
                self.failure(Some(id), code, &error.detail)
            })?;
        Ok(entry)
    }

    fn apply_package(&self, id: &str, archive: &Path, entry: &IndexEntry) -> Result<(), String> {
        let bytes = std::fs::read(archive)
            .map_err(|error| self.failure(Some(id), download::Failure::io(&error).code, &error.to_string()))?;
        let staging = self.root.join("plugins").join(format!(".staging-{id}"));
        let extracted = (|| {
            if staging.exists() { std::fs::remove_dir_all(&staging).map_err(|error| error.to_string())?; }
            std::fs::create_dir_all(&staging).map_err(|error| error.to_string())?;
            packages::extract(&bytes, &staging, entry)
        })();
        let manifest = match extracted {
            Ok(m) => m,
            Err(error) => {
                let _ = std::fs::remove_dir_all(&staging);
                return Err(self.failure(Some(id), download::storage_code(&error, "plugin_package_invalid"), &error));
            }
        };
        let mut next = self.snapshot().registry;
        let old = next.installed.get(id).cloned();
        let enabled = old.as_ref().is_some_and(|p| p.enabled);
        let directory = self.root.join("plugins").join(id);
        let backup = self.root.join("plugins").join(format!(".backup-{id}"));
        if backup.exists() { std::fs::remove_dir_all(&backup).map_err(|error| self.failure(Some(id), "plugin_install_failed", &error.to_string()))?; }
        self.stop(id);
        if directory.exists() {
            if let Err(error) = std::fs::rename(&directory, &backup) {
                if enabled { let _ = self.start(id); }
                return Err(self.failure(Some(id), "plugin_install_failed", &error.to_string()));
            }
        }
        let apply = (|| {
            std::fs::rename(&staging, &directory).map_err(|e| e.to_string())?;
            let settings = storage::upgrade_settings(old.as_ref(), &manifest);
            let mut installed = Installed { manifest, enabled, directory: directory.clone(), development: false, settings };
            super::transfer::restore_install(&self.root, &mut installed);
            next.installed.insert(id.into(), installed);
            self.persist(next)
        })();
        if let Err(error) = apply {
            let _ = std::fs::remove_dir_all(&directory);
            if backup.exists() { let _ = std::fs::rename(&backup, &directory); }
            if enabled { let _ = self.start(id); }
            return Err(self.failure(Some(id), download::storage_code(&error, "plugin_install_failed"), &error));
        }
        if backup.exists() { let _ = std::fs::remove_dir_all(backup); }
        if self.snapshot().registry.installed.get(id).is_some_and(|p| p.enabled) {
            self.start(id).map_err(|error| self.failure(Some(id), "plugin_start_failed", &error))?;
        }
        Ok(())
    }

    pub fn enable(&self, id: &str, enabled: bool) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let mut next = self.snapshot().registry;
        let p = next.installed.get_mut(id).ok_or("Plugin not installed")?;
        if p.development && (!next.developer_mode || !self.allows_development()) { return Err("Developer mode is disabled".into()); }
        p.enabled = enabled;
        self.stop(id);
        self.persist(next)?;
        if enabled {
            if let Err(error) = self.start(id) {
                let mut rollback = self.snapshot().registry;
                if let Some(p) = rollback.installed.get_mut(id) { p.enabled = false; }
                self.persist(rollback)?;
                return Err(self.failure(Some(id), "plugin_start_failed", &error));
            }
        }
        Ok(())
    }

    /// `uninstall` as a job, so a second click returns at once and the page can follow it.
    pub async fn remove(&self, id: &str) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let job = self.jobs.begin(id, Phase::Uninstalling)?;
        let result = {
            let _guard = self.operation.lock().await;
            self.uninstall(id)
        };
        job.finish(&result.as_ref().map(|_| ()).map_err(|_| "plugin_uninstall_failed".to_owned()));
        result
    }

    pub fn uninstall(&self, id: &str) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let mut next = self.snapshot().registry;
        let p = next.installed.remove(id).ok_or("Plugin not installed")?;
        if p.development && !self.allows_development() { return Err("Development plugins are disabled".into()); }
        let expected = self.root.join("plugins").join(id);
        if !p.development && p.directory != expected { return Err("Unsafe plugin installation path".into()); }
        self.stop(id);
        // Finish outstanding actions first, then disconnect only the integration this plugin wrote.
        if !p.development && id == "minimax" && p.manifest.runtime.command == "minimax.exe" && expected.join("minimax.exe").is_file() {
            if let Err(error) = super::process::disconnect_minimax(&expected) {
                if p.enabled { let _ = self.start(id); }
                return Err(error);
            }
        }
        for s in &p.manifest.settings { if s.kind == "secret" { storage::set_secret(id, &s.key, "")?; } }
        if !p.development {
            if let Err(error) = std::fs::remove_dir_all(expected) {
                if p.enabled { let _ = self.start(id); }
                return Err(error.to_string());
            }
        }
        self.persist(next)?;
        super::transfer::forget(&self.root, id)
    }

    pub fn setting(&self, id: &str, key: &str, value: Value) -> Result<(), String> {
        if !self.enabled { return Ok(()); }
        if !self.allows(id) { return Err("Plugin is unavailable in this build".into()); }
        let mut next = self.snapshot().registry;
        let p = next.installed.get_mut(id).ok_or("Plugin not installed")?;
        if p.development && !self.allows_development() { return Err("Development plugins are disabled".into()); }
        let s = p.manifest.settings.iter().find(|s| s.key == key).ok_or("Unknown plugin setting")?;
        if !s.accepts(&value) { return Err("Invalid plugin setting value".into()); }
        if s.kind == "secret" { storage::set_secret(id, key, value.as_str().ok_or("Invalid secret")?)?; }
        else { p.settings.insert(key.into(), value); }
        let enabled = p.enabled;
        self.stop(id);
        self.persist(next)?;
        if enabled { self.start(id)?; }
        Ok(())
    }

    pub fn action(&self, id: &str, action: &str) -> Result<Value, String> {
        if !self.enabled { return Ok(Value::Null); }
        let p = self.installed_for_runtime(id)?;
        let live = self.snapshot();
        let data = live.live.get(id).map(|l| &l.data);
        let row = data.and_then(|d| d.sessions.iter().find(|s| s.action.as_deref() == Some(action)
            || s.action_prefixes.iter().any(|prefix| action.starts_with(prefix))));
        // The composer builds its IDs at submit time. The declaring plugin validates the suffix.
        let create = data.is_some_and(|d| d.composer && action.starts_with("create."));
        // List management uses the namespaces the plugin declared beside its task lists.
        let list = data.is_some_and(|d| d.task_list_actions.iter().any(|prefix| action.starts_with(prefix)));
        let declared = create || list || row.is_some() || p.manifest.actions.iter().any(|a| a.id == action)
            || data.is_some_and(|d| d.notifications.iter().any(|n| n.action.as_deref() == Some(action)));
        if !declared { return Err("Unknown plugin action".into()); }
        // A list write reaches the provider like a task write, so it gets the same longer reply
        // window and the same "unconfirmed" wording when the outcome cannot be known.
        let task_write = create || list || row.is_some_and(|s| s.kind.as_deref() == Some("task"));
        let reply = self.workers.lock().map_err(|e| e.to_string())?.get(id).ok_or("Plugin is stopped")?.request("action", json!({"id":action}))?;
        // A task write may still be executing after the start window; the host keeps waiting for
        // its outcome. Other actions keep the old 16 s answer.
        let mut wait = process::ACTION_TIMEOUT + std::time::Duration::from_secs(1);
        if task_write { wait = process::ACTION_REPLY_TIMEOUT + std::time::Duration::from_secs(1); }
        let result = reply.recv_timeout(wait)
            .unwrap_or_else(|_| Err(process::ACTION_UNCONFIRMED.into()));
        // Existing non-task callers still use the generic timeout feedback.
        result.map_err(|error| if !task_write && matches!(error.as_str(), process::ACTION_EXPIRED | process::ACTION_UNCONFIRMED) {
            "Plugin action timeout".into()
        } else { error })
    }
}
