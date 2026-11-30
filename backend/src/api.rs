//! JSON API used by the web app. Every route needs a signed-in user.

use crate::{
    ai,
    app::{StatePatch, new_device, new_fixture},
    db,
    engine::Command,
    model::{
        Device, Fixture, FixtureState, Look, MAX_GROUP, Playlist, PlaylistEntry, Preset,
        ScriptKind, ScriptSource, Season, Settings, Slot, TransitionChoice, TransitionSpec, slug,
    },
    playlist, proposals,
    script::Scripts,
    web::{ApiError, Result, Server},
};
use axum::{
    Json, Router,
    extract::{Path, State},
    http::HeaderMap,
    response::{IntoResponse, Response},
    routing::{get, post, put},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::Digest;

type S = State<Server>;

pub fn routes() -> Router<Server> {
    Router::new()
        .route("/api/state", get(state))
        .route("/api/settings", get(settings).put(update_settings))
        .route("/api/settings/follow", post(follow_all))
        .route("/api/devices", post(create_device))
        .route(
            "/api/devices/{id}",
            put(update_device).delete(delete_device),
        )
        .route("/api/devices/{id}/refresh", post(refresh_device))
        .route("/api/devices/{id}/identify", post(identify))
        .route("/api/devices/{id}/clear-movies", post(clear_movies))
        .route("/api/devices/{id}/lights", post(edit_lights))
        .route("/api/fixtures", post(create_fixture))
        .route(
            "/api/fixtures/{id}",
            put(update_fixture).delete(delete_fixture),
        )
        .route("/api/fixtures/{id}/state", post(set_state))
        .route("/api/fixtures/{id}/try", post(try_draft))
        .route("/api/fixtures/{id}/restore", post(restore))
        .route("/api/presets", post(create_preset))
        .route(
            "/api/presets/{id}",
            put(update_preset).delete(delete_preset),
        )
        .route("/api/playlists", get(list_playlists).post(create_playlist))
        .route(
            "/api/playlists/{id}",
            put(update_playlist).delete(delete_playlist),
        )
        .route("/api/scripts", post(create_script))
        .route("/api/scripts/check", post(check_script))
        .route(
            "/api/scripts/{id}",
            get(script).put(update_script).delete(delete_script),
        )
        .route(
            "/api/scripts/{id}/defaults",
            put(save_effect_defaults).delete(reset_effect_defaults),
        )
        .route("/api/scripts/{id}/versions/{version}", get(script_version))
        .route("/api/scripts/{id}/restore", post(restore_script))
        .route("/api/ai/generate", post(generate))
        .route("/api/ai/name-preset/{id}", post(name_preset))
        .route("/api/ai/suggest-looks", post(suggest_looks))
        .route("/api/ai/playlist", post(ai_playlist))
        .route(
            "/api/images",
            post(upload_image).layer(axum::extract::DefaultBodyLimit::max(20 * 1024 * 1024)),
        )
        .route("/api/docs/effects", get(effect_docs))
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> std::result::Result<T, String> + Send + 'static,
) -> Result<T> {
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| ApiError::bad(e.to_string()))?
        .map_err(ApiError::bad)
}

async fn state(State(s): S, headers: HeaderMap) -> Result<Response> {
    let (user, renewed) = s.session(&headers)?;
    let body = {
        let db = s.app.db()?;
        let devices = db::devices(&db)?;
        let fixtures: Vec<Value> = db::fixtures(&db)?
            .into_iter()
            .map(|(fixture, state)| {
                let points = devices.iter().find(|d| d.id == fixture.device_id).map(|d| {
                    let l = crate::layout::fixture_layout(d, &fixture);
                    let round = |v: f32| (v * 1000.0).round() / 1000.0;
                    json!({
                        "aspect": l.aspect,
                        "points": l.points.iter().map(|p| p.map(round)).collect::<Vec<_>>(),
                    })
                });
                let playing = s.app.playing(&fixture.id);
                json!({ "fixture": fixture, "state": state, "layout": points, "playing": playing })
            })
            .collect();
        json!({
            "user": user,
            "devices": devices,
            "fixtures": fixtures,
            "presets": db::presets(&db)?,
            "playlists": db::playlists(&db)?,
            "settings": db::settings(&db)?,
            "scripts": db::scripts(&db)?,
            "status": *s.app.engine.status.read().unwrap(),
            "ai": s.app.ai.is_some(),
        })
    };
    let mut response = Json(body).into_response();
    if let Some(c) = renewed {
        response
            .headers_mut()
            .insert(axum::http::header::SET_COOKIE, c);
    }
    Ok(response)
}

// ---- Settings ----

async fn settings(State(s): S, headers: HeaderMap) -> Result<Json<Settings>> {
    s.user(&headers)?;
    Ok(Json(s.app.settings()?))
}

async fn update_settings(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<Settings>,
) -> Result<Json<Settings>> {
    s.user(&headers)?;
    check_transitions(&*s.app.db()?, body.transitions.all())?;
    s.app.save_settings(&body)?;
    Ok(Json(body))
}

#[derive(Deserialize)]
struct FollowBody {
    slot: Slot,
}

/// Makes every light use the transitions for all lights in one slot.
async fn follow_all(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<FollowBody>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let app = s.app.clone();
    let lights = blocking(move || app.follow_all(body.slot)).await?;
    Ok(Json(json!({ "lights": lights })))
}

// ---- Devices ----

#[derive(Deserialize)]
struct NewDevice {
    name: String,
    ip: String,
    #[serde(default)]
    kind: crate::model::DeviceKind,
}

fn valid_ip(ip: &str) -> std::result::Result<(), String> {
    let ip = ip.trim();
    if ip.is_empty()
        || ip.len() > 253
        || !ip
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || ".-:".contains(c))
    {
        return Err("Enter the device's IP address or host name.".into());
    }
    Ok(())
}

async fn create_device(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<NewDevice>,
) -> Result<Json<Device>> {
    s.user(&headers)?;
    valid_ip(&body.ip)?;
    if slug(&body.name).is_empty() {
        return Err(ApiError::bad("Give the string a name."));
    }
    let device = new_device(&body.name, &body.ip, true, body.kind);
    {
        let db = s.app.db()?;
        if db::device(&db, &device.id)?.is_some() {
            return Err(ApiError::bad("A device with that name already exists."));
        }
        if db::fixture(&db, &device.name)?.is_some() {
            return Err(ApiError::bad("A light with that name already exists."));
        }
        db::save_device(&db, &device)?;
        let sort = db::fixtures(&db)?.len() as i64 + 1;
        db::save_fixture(
            &db,
            &new_fixture(&device.name, &device, 0, 0, sort),
            &FixtureState::default(),
        )?;
        crate::app::App::skip_running_schedules(&db, &device.name)?;
    }
    let app = s.app.clone();
    let id = device.id.clone();
    match blocking(move || app.refresh_device(&id)).await {
        Ok(device) => Ok(Json(device)),
        Err(e) => {
            s.app.changed();
            Err(ApiError::bad(format!(
                "Saved, but the string did not answer: {}",
                e.1
            )))
        }
    }
}

async fn update_device(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(mut body): Json<Device>,
) -> Result<Json<Device>> {
    s.user(&headers)?;
    valid_ip(&body.ip)?;
    let old = db::device(&*s.app.db()?, &id)?.ok_or_else(|| ApiError::not_found("The string"))?;
    body.id = id.clone();
    body.max_fps = body.max_fps.clamp(1.0, 60.0);
    body.output.gamma = body.output.gamma.clamp(1.0, 3.5);
    body.output.white = body.output.white.clamp(0.0, 1.0);
    body.output.gains = body.output.gains.map(|g| g.clamp(0.0, 2.0));
    let bytes = old.output.bytes_per_led();
    let order = body.output.order.to_uppercase();
    let mut letters: Vec<char> = order.chars().collect();
    letters.sort();
    let expected: &[char] = if bytes == 4 {
        &['B', 'G', 'R', 'W']
    } else {
        &['B', 'G', 'R']
    };
    if letters != expected {
        return Err(ApiError::bad(format!(
            "The channel order must use each of {} once.",
            expected.iter().collect::<String>()
        )));
    }
    body.output.order = order;
    body.lifx_blend_ms = body.lifx_blend_ms.min(1000);
    // Read-only facts come from the device itself.
    body.kind = old.kind;
    body.led_count = old.led_count;
    body.info = old.info;
    body.lifx = old.lifx;
    body.layout = old.layout;
    db::save_device(&*s.app.db()?, &body)?;
    let app = s.app.clone();
    let enabled_now = body.enabled && !old.enabled;
    blocking(move || app.sync_device(&id, enabled_now)).await?;
    s.app.changed();
    Ok(Json(body))
}

async fn delete_device(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let app = s.app.clone();
    let id2 = id.clone();
    blocking(move || {
        app.engine.remove(&id2);
        db::delete_device(&*app.db()?, &id2)
    })
    .await?;
    s.app.changed();
    Ok(Json(json!({})))
}

async fn refresh_device(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Device>> {
    s.user(&headers)?;
    let app = s.app.clone();
    Ok(Json(blocking(move || app.refresh_device(&id)).await?))
}

#[derive(Deserialize)]
struct Identify {
    start: Option<usize>,
    count: Option<usize>,
}

async fn identify(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Identify>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let range = body
        .start
        .map(|start| (start, body.count.unwrap_or(1).max(1)));
    s.app.engine.send(&id, Command::Identify(range));
    Ok(Json(json!({})))
}

async fn clear_movies(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    s.app.engine.send(&id, Command::ClearMovies);
    Ok(Json(json!({})))
}

// ---- Fixtures ----

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewFixture {
    id: String,
    device_id: String,
    start: usize,
    count: usize,
}

fn check_range(device: &Device, f: &Fixture) -> std::result::Result<(), String> {
    if device.led_count > 0 && f.start + f.count > device.led_count {
        return Err(format!(
            "{} has {} LEDs; LEDs {}–{} don't exist.",
            device.name,
            device.led_count,
            f.start,
            f.start + f.count - 1
        ));
    }
    if f.count == 0 {
        return Err("A light needs at least one LED.".into());
    }
    let (lo, hi) = (crate::layout::MIN_SCALE, crate::layout::MAX_SCALE);
    if !(lo..=hi).contains(&f.scale) {
        return Err(format!("The effect size must be between {lo} and {hi}."));
    }
    Ok(())
}

async fn create_fixture(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<NewFixture>,
) -> Result<Json<Fixture>> {
    s.user(&headers)?;
    let id = body.id.trim().to_string();
    valid_light_id(&id)?;
    let fixture = {
        let db = s.app.db()?;
        let device =
            db::device(&db, &body.device_id)?.ok_or_else(|| ApiError::not_found("The string"))?;
        if db::fixture(&db, &id)?.is_some() {
            return Err(ApiError::bad("A light with that name already exists."));
        }
        let sort = db::fixtures(&db)?.len() as i64 + 1;
        let fixture = new_fixture(&id, &device, body.start, body.count, sort);
        check_range(&device, &fixture)?;
        db::save_fixture(&db, &fixture, &FixtureState::default())?;
        crate::app::App::skip_running_schedules(&db, &fixture.id)?;
        fixture
    };
    let app = s.app.clone();
    let device = fixture.device_id.clone();
    blocking(move || app.sync_device(&device, false)).await?;
    s.app.changed();
    Ok(Json(fixture))
}

async fn update_fixture(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(mut body): Json<Fixture>,
) -> Result<Json<Fixture>> {
    s.user(&headers)?;
    body.id = id.clone();
    if body.name.trim().is_empty() {
        return Err(ApiError::bad("Give the light a name."));
    }
    if body.group > MAX_GROUP {
        return Err(ApiError::bad("Pick one of the light groups."));
    }
    let (device, regrouped) = {
        let db = s.app.db()?;
        let (old, state) =
            db::fixture(&db, &id)?.ok_or_else(|| ApiError::not_found("The light"))?;
        body.device_id = old.device_id;
        let device =
            db::device(&db, &body.device_id)?.ok_or_else(|| ApiError::not_found("The string"))?;
        check_range(&device, &body)?;
        check_transitions(&db, body.transitions.own())?;
        db::save_fixture(&db, &body, &state)?;
        (device.id, old.group != body.group)
    };
    let app = s.app.clone();
    blocking(move || app.sync_device(&device, false)).await?;
    // Opting out of seasonal playlists ends one that's on right away.
    s.app.run_schedules(playlist::today())?;
    if regrouped {
        s.app.regroup(&id)?;
    }
    s.app.changed();
    Ok(Json(body))
}

async fn delete_fixture(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let (fixture, _) = s.app.fixture(&id)?;
    // Switch it off first so its LEDs go dark.
    let _ = s.app.set_state(
        &id,
        StatePatch {
            power: Some(false),
            transition_ms: Some(0),
            ..Default::default()
        },
    );
    db::delete_fixture(&*s.app.db()?, &id)?;
    let app = s.app.clone();
    blocking(move || app.sync_device(&fixture.device_id, false)).await?;
    s.app.changed();
    Ok(Json(json!({})))
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
struct RangeEdit {
    id: String,
    start: usize,
    count: usize,
}

/// Changes to how a string is split into lights, applied all at once so no
/// two lights ever share LEDs in between: new ranges for existing lights, an
/// optional new light (named by its id) and lights to remove (merged away).
#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
struct LightsEdit {
    ranges: Vec<RangeEdit>,
    create: Option<RangeEdit>,
    remove: Vec<String>,
}

fn valid_light_id(id: &str) -> std::result::Result<(), String> {
    if id.is_empty() || id.contains(['/', '+', '#']) {
        return Err("Use a name without /, + or #; it is also the light's MQTT id.".into());
    }
    Ok(())
}

/// The lights to save (changed and new) after `edit`, checked against the
/// string's other lights. `lights` are the string's current lights.
fn plan_lights(
    device: &Device,
    lights: &[Fixture],
    edit: &LightsEdit,
    sort: i64,
) -> std::result::Result<(Vec<Fixture>, Option<Fixture>), String> {
    let on_string = |id: &str| {
        lights
            .iter()
            .find(|f| f.id == id)
            .ok_or_else(|| format!("{id} isn't a light on {}.", device.name))
    };
    let mut changed: Vec<Fixture> = vec![];
    for r in &edit.ranges {
        if changed.iter().any(|f| f.id == r.id) {
            return Err(format!("{} is listed twice.", r.id));
        }
        let mut f = on_string(&r.id)?.clone();
        f.start = r.start;
        f.count = r.count;
        changed.push(f);
    }
    for id in &edit.remove {
        on_string(id)?;
        if changed.iter().any(|f| f.id == *id) {
            return Err(format!("{id} can't be both changed and removed."));
        }
    }
    let created = match &edit.create {
        Some(r) => {
            let id = r.id.trim();
            valid_light_id(id)?;
            if lights.iter().any(|f| f.id == id) {
                return Err("A light with that name already exists.".into());
            }
            Some(new_fixture(id, device, r.start, r.count, sort))
        }
        None => None,
    };
    let touched: Vec<&Fixture> = changed.iter().chain(&created).collect();
    if touched.is_empty() && edit.remove.is_empty() {
        return Err("Nothing to change.".into());
    }
    for f in &touched {
        check_range(device, f)?;
    }
    // Every light that remains, with its new range.
    let after: Vec<&Fixture> = lights
        .iter()
        .filter(|f| !edit.remove.contains(&f.id) && !changed.iter().any(|c| c.id == f.id))
        .chain(touched.iter().copied())
        .collect();
    for a in &touched {
        for b in &after {
            if a.id != b.id && a.start < b.start + b.count && b.start < a.start + a.count {
                let lo = a.start.max(b.start);
                let hi = (a.start + a.count).min(b.start + b.count);
                return Err(format!(
                    "{} and {} would share LEDs {}–{}.",
                    a.name,
                    b.name,
                    lo,
                    hi - 1
                ));
            }
        }
    }
    Ok((changed, created))
}

async fn edit_lights(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(edit): Json<LightsEdit>,
) -> Result<Json<Vec<Fixture>>> {
    s.user(&headers)?;
    let saved = {
        let db = s.app.db()?;
        let device = db::device(&db, &id)?.ok_or_else(|| ApiError::not_found("The string"))?;
        let all = db::fixtures(&db)?;
        let lights: Vec<Fixture> = all
            .iter()
            .filter(|(f, _)| f.device_id == id)
            .map(|(f, _)| f.clone())
            .collect();
        let (changed, created) = plan_lights(&device, &lights, &edit, all.len() as i64 + 1)?;
        if let Some(f) = &created
            && all.iter().any(|(o, _)| o.id == f.id)
        {
            return Err(ApiError::bad("A light with that name already exists."));
        }
        let tx = db
            .unchecked_transaction()
            .map_err(|e| ApiError::bad(e.to_string()))?;
        for f in &changed {
            if let Some((_, state)) = all.iter().find(|(o, _)| o.id == f.id) {
                db::save_fixture(&tx, f, state)?;
            }
        }
        for id in &edit.remove {
            db::delete_fixture(&tx, id)?;
        }
        if let Some(f) = &created {
            db::save_fixture(&tx, f, &FixtureState::default())?;
        }
        tx.commit().map_err(|e| ApiError::bad(e.to_string()))?;
        if let Some(f) = &created {
            crate::app::App::skip_running_schedules(&db, &f.id)?;
        }
        changed.into_iter().chain(created).collect()
    };
    let app = s.app.clone();
    blocking(move || app.sync_device(&id, false)).await?;
    s.app.changed();
    Ok(Json(saved))
}

async fn set_state(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(patch): Json<StatePatch>,
) -> Result<Json<FixtureState>> {
    s.user(&headers)?;
    Ok(Json(s.app.set_state(&id, patch)?))
}

#[derive(Deserialize)]
struct Draft {
    source: String,
    #[serde(default)]
    params: Value,
    #[serde(default)]
    colors: Vec<String>,
}

async fn try_draft(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Draft>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let source = body.source.clone();
    blocking(move || Scripts::check(&source, false).map(|_| ())).await?;
    // The same code keeps the same version, so trying settings doesn't restart it.
    let digest = sha2::Sha256::digest(body.source.as_bytes());
    let version =
        -(i64::from_le_bytes(digest[..8].try_into().unwrap_or_default()) & 0x7fff_ffff_ffff);
    s.app.try_draft(
        &id,
        ScriptSource {
            id: "draft".into(),
            version,
            kind: ScriptKind::Effect,
            source: body.source,
        },
        Look {
            script_id: "draft".into(),
            params: body.params,
            colors: body.colors,
        },
    )?;
    Ok(Json(json!({})))
}

async fn restore(State(s): S, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    s.user(&headers)?;
    s.app.restore(&id)?;
    Ok(Json(json!({})))
}

// ---- Presets ----

#[derive(Deserialize)]
struct PresetBody {
    name: String,
    look: Look,
}

async fn create_preset(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<PresetBody>,
) -> Result<Json<Preset>> {
    s.user(&headers)?;
    let preset = {
        let db = s.app.db()?;
        let presets = db::presets(&db)?;
        // Unnamed presets are numbered: "Preset 1", "Preset 2"…
        let name = match body.name.trim() {
            "" => proposals::next_preset_name(&presets),
            name => name.to_string(),
        };
        if presets.iter().any(|p| p.name.eq_ignore_ascii_case(&name)) {
            return Err(ApiError::bad("A preset with that name already exists."));
        }
        let mut id = slug(&name);
        if id.is_empty() || presets.iter().any(|p| p.id == id) {
            id = format!("preset-{}", &crate::web::token()[..8]);
        }
        let preset = Preset {
            id,
            name,
            look: body.look,
            sort: presets.len() as i64 + 1,
        };
        db::save_preset(&db, &preset)?;
        preset
    };
    s.app.changed();
    Ok(Json(preset))
}

async fn update_preset(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<PresetBody>,
) -> Result<Json<Preset>> {
    s.user(&headers)?;
    let preset = {
        let db = s.app.db()?;
        let presets = db::presets(&db)?;
        let old = presets
            .iter()
            .find(|p| p.id == id)
            .ok_or_else(|| ApiError::not_found("The preset"))?;
        let name = body.name.trim().to_string();
        if presets
            .iter()
            .any(|p| p.id != id && p.name.eq_ignore_ascii_case(&name))
        {
            return Err(ApiError::bad("A preset with that name already exists."));
        }
        let preset = Preset {
            id: id.clone(),
            name,
            look: body.look,
            sort: old.sort,
        };
        db::save_preset(&db, &preset)?;
        preset
    };
    s.app.changed();
    Ok(Json(preset))
}

async fn delete_preset(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    {
        let db = s.app.db()?;
        db::delete_preset(&db, &id)?;
        // Playlist entries fall back to their own effect.
        for mut p in db::playlists(&db)? {
            if p.entries
                .iter()
                .any(|e| e.preset_id.as_deref() == Some(&id))
            {
                for e in &mut p.entries {
                    if e.preset_id.as_deref() == Some(&id) {
                        e.preset_id = None;
                    }
                }
                db::save_playlist(&db, &p)?;
            }
        }
    }
    s.app.changed();
    Ok(Json(json!({})))
}

// ---- Playlists ----

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlaylistBody {
    name: String,
    entries: Vec<PlaylistEntry>,
    #[serde(default)]
    shuffle: bool,
    #[serde(default)]
    transitions: TransitionChoice,
    #[serde(default)]
    season: Option<Season>,
    #[serde(default)]
    auto_enabled: bool,
    #[serde(default)]
    lights: Option<Vec<String>>,
}

/// Every transition must name a saved transition script.
fn check_transitions<'a>(
    db: &rusqlite::Connection,
    specs: impl IntoIterator<Item = &'a TransitionSpec>,
) -> std::result::Result<(), ApiError> {
    for t in specs {
        if db::script_source(db, &t.script_id, None)?
            .is_none_or(|s| s.kind != ScriptKind::Transition)
        {
            return Err(ApiError::bad(format!(
                "No transition called {}.",
                t.script_id
            )));
        }
    }
    Ok(())
}

/// Checks a playlist and fills in its id and order; `id` is set for an update.
fn checked_playlist(
    db: &rusqlite::Connection,
    id: Option<&str>,
    body: PlaylistBody,
) -> std::result::Result<Playlist, ApiError> {
    let name = body.name.trim().to_string();
    if name.is_empty() {
        return Err(ApiError::bad("Give the playlist a name."));
    }
    let playlists = db::playlists(db)?;
    if playlists
        .iter()
        .any(|p| Some(p.id.as_str()) != id && p.name.eq_ignore_ascii_case(&name))
    {
        return Err(ApiError::bad("A playlist with that name already exists."));
    }
    let presets = db::presets(db)?;
    for e in &body.entries {
        if db::script_source(db, &e.script_id, None)?.is_none_or(|s| s.kind != ScriptKind::Effect) {
            return Err(ApiError::bad(format!("No effect called {}.", e.script_id)));
        }
        if let Some(p) = &e.preset_id
            && !presets.iter().any(|x| x.id == *p)
        {
            return Err(ApiError::bad(format!("No preset called {p}.")));
        }
        if !(1.0..=86_400.0).contains(&e.duration_s) {
            return Err(ApiError::bad("Each entry plays for 1 second to 24 hours."));
        }
    }
    check_transitions(db, body.transitions.iter())?;
    if let Some(season) = &body.season {
        season.validate().map_err(ApiError::bad)?;
    }
    let lights = match body.lights {
        Some(lights) => {
            let fixtures = db::fixtures(db)?;
            if let Some(l) = lights
                .iter()
                .find(|l| !fixtures.iter().any(|(f, _)| f.id == **l))
            {
                return Err(ApiError::bad(format!("No light called {l}.")));
            }
            Some(lights)
        }
        None => None,
    };
    let (id, builtin, sort, removed) = match id {
        Some(id) => {
            let old = playlists
                .iter()
                .find(|p| p.id == id)
                .ok_or_else(|| ApiError::not_found("The playlist"))?;
            // Effects taken out stay out when new built-in effects are added.
            let mut removed: Vec<String> = old
                .removed
                .iter()
                .chain(old.entries.iter().map(|e| &e.script_id))
                .filter(|s| !body.entries.iter().any(|e| e.script_id == **s))
                .cloned()
                .collect();
            removed.sort();
            removed.dedup();
            (id.to_string(), old.builtin, old.sort, removed)
        }
        None => {
            let mut id = slug(&name);
            if id.is_empty() || playlists.iter().any(|p| p.id == id) {
                id = format!("playlist-{}", &crate::web::token()[..8]);
            }
            let sort = playlists.iter().map(|p| p.sort).max().unwrap_or(0) + 1;
            (id, false, sort, vec![])
        }
    };
    Ok(Playlist {
        id,
        name,
        entries: body.entries,
        shuffle: body.shuffle,
        transitions: body.transitions,
        auto_enabled: body.auto_enabled && body.season.is_some(),
        season: body.season,
        lights,
        builtin,
        removed,
        sort,
    })
}

async fn list_playlists(State(s): S, headers: HeaderMap) -> Result<Json<Vec<Playlist>>> {
    s.user(&headers)?;
    Ok(Json(db::playlists(&*s.app.db()?)?))
}

async fn create_playlist(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<PlaylistBody>,
) -> Result<Json<Playlist>> {
    s.user(&headers)?;
    let playlist = {
        let db = s.app.db()?;
        let playlist = checked_playlist(&db, None, body)?;
        db::save_playlist(&db, &playlist)?;
        db::skip_running_occurrence(&db, &playlist, playlist::today())?;
        playlist
    };
    s.app.run_schedules(playlist::today())?;
    s.app.changed();
    Ok(Json(playlist))
}

/// Lights playing the playlist pick up the change at their next entry; a
/// changed schedule starts or ends right away.
async fn update_playlist(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<PlaylistBody>,
) -> Result<Json<Playlist>> {
    s.user(&headers)?;
    let playlist = {
        let db = s.app.db()?;
        let playlist = checked_playlist(&db, Some(&id), body)?;
        db::save_playlist(&db, &playlist)?;
        db::skip_running_occurrence(&db, &playlist, playlist::today())?;
        playlist
    };
    s.app.run_schedules(playlist::today())?;
    s.app.changed();
    Ok(Json(playlist))
}

async fn delete_playlist(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    db::delete_playlist(&*s.app.db()?, &id)?;
    s.app.playlist_deleted(&id)?;
    s.app.changed();
    Ok(Json(json!({})))
}

// ---- Scripts ----

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewScript {
    kind: ScriptKind,
    source: String,
    #[serde(default)]
    note: String,
}

#[derive(Deserialize)]
struct ScriptBody {
    source: String,
    #[serde(default)]
    note: String,
}

async fn script(State(s): S, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>> {
    s.user(&headers)?;
    let db = s.app.db()?;
    let info = db::script(&db, &id)?.ok_or_else(|| ApiError::not_found("The script"))?;
    let source = db::script_source(&db, &id, None)?
        .map(|s| s.source)
        .unwrap_or_default();
    Ok(Json(
        json!({ "info": info, "source": source, "versions": db::script_versions(&db, &id)? }),
    ))
}

/// Settings and colours to make an effect's defaults.
#[derive(Deserialize)]
struct DefaultsBody {
    #[serde(default)]
    params: serde_json::Map<String, Value>,
    /// One `#rrggbb` per colour slot.
    #[serde(default)]
    colors: Vec<String>,
}

async fn save_effect_defaults(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<DefaultsBody>,
) -> Result<Json<db::ScriptInfo>> {
    s.user(&headers)?;
    let info = {
        let db = s.app.db()?;
        let written = db::script_as_written(&db, &id)?
            .filter(|i| i.kind == ScriptKind::Effect)
            .ok_or_else(|| ApiError::not_found("The effect"))?;
        let d = written
            .meta
            .defaults_from(&body.params, &body.colors)
            .map_err(ApiError::bad)?;
        db::save_effect_defaults(&db, &id, &d)?;
        db::script(&db, &id)?.ok_or_else(|| ApiError::not_found("The effect"))?
    };
    s.app.changed();
    Ok(Json(info))
}

async fn reset_effect_defaults(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<db::ScriptInfo>> {
    s.user(&headers)?;
    let info = {
        let db = s.app.db()?;
        db::save_effect_defaults(&db, &id, &Default::default())?;
        db::script(&db, &id)?.ok_or_else(|| ApiError::not_found("The effect"))?
    };
    s.app.changed();
    Ok(Json(info))
}

async fn script_version(
    State(s): S,
    headers: HeaderMap,
    Path((id, version)): Path<(String, i64)>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let source = db::script_source(&*s.app.db()?, &id, Some(version))?
        .ok_or_else(|| ApiError::not_found("That version"))?;
    Ok(Json(
        json!({ "source": source.source, "version": source.version }),
    ))
}

async fn create_script(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<NewScript>,
) -> Result<Json<db::ScriptInfo>> {
    let user = s.user(&headers)?;
    let app = s.app.clone();
    let info = blocking(move || {
        let transition = body.kind == ScriptKind::Transition;
        let (meta, _) = Scripts::check(&body.source, transition)?;
        let db = app.db()?;
        let id = db::new_script_id(&db, &meta.name)?;
        let note = if body.note.trim().is_empty() {
            "Created".to_string()
        } else {
            body.note
        };
        db::save_script(&db, &id, body.kind, &body.source, &note, &user, false)
    })
    .await?;
    s.app.changed();
    Ok(Json(info))
}

async fn update_script(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<ScriptBody>,
) -> Result<Json<db::ScriptInfo>> {
    let user = s.user(&headers)?;
    let app = s.app.clone();
    let id2 = id.clone();
    let info = blocking(move || {
        let db = app.db()?;
        let current = db::script(&db, &id2)?.ok_or("The script was not found.")?;
        if current.builtin {
            return Err("Built-in scripts can't be changed; duplicate it first.".to_string());
        }
        let note = if body.note.trim().is_empty() {
            "Edited".to_string()
        } else {
            body.note
        };
        db::save_script(&db, &id2, current.kind, &body.source, &note, &user, false)
    })
    .await?;
    s.app.engine.broadcast_script_change(&id);
    s.app.changed();
    Ok(Json(info))
}

#[derive(Deserialize)]
struct RestoreBody {
    version: i64,
}

async fn restore_script(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<RestoreBody>,
) -> Result<Json<db::ScriptInfo>> {
    let user = s.user(&headers)?;
    let app = s.app.clone();
    let id2 = id.clone();
    let info = blocking(move || {
        let db = app.db()?;
        let current = db::script(&db, &id2)?.ok_or("The script was not found.")?;
        if current.builtin {
            return Err("Built-in scripts can't be changed.".to_string());
        }
        let old = db::script_source(&db, &id2, Some(body.version))?
            .ok_or("That version was not found.")?;
        db::save_script(
            &db,
            &id2,
            current.kind,
            &old.source,
            &format!("Restored version {}", body.version),
            &user,
            false,
        )
    })
    .await?;
    s.app.engine.broadcast_script_change(&id);
    s.app.changed();
    Ok(Json(info))
}

async fn delete_script(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    {
        let db = s.app.db()?;
        let info = db::script(&db, &id)?.ok_or_else(|| ApiError::not_found("The script"))?;
        if info.builtin {
            return Err(ApiError::bad("Built-in scripts can't be deleted."));
        }
        let all_lights = db::settings(&db)?
            .transitions
            .all()
            .any(|t| t.script_id == id)
            .then(|| "the transitions for all lights".to_string());
        let used_by: Vec<String> = db::fixtures(&db)?
            .into_iter()
            .filter(|(f, s)| {
                s.look.script_id == id || f.transitions.own().any(|t| t.script_id == id)
            })
            .map(|(f, _)| f.name)
            .chain(all_lights)
            .chain(
                db::presets(&db)?
                    .into_iter()
                    .filter(|p| p.look.script_id == id)
                    .map(|p| p.name),
            )
            .chain(
                db::playlists(&db)?
                    .into_iter()
                    .filter(|p| {
                        p.entries.iter().any(|e| e.script_id == id)
                            || p.transitions.iter().any(|t| t.script_id == id)
                    })
                    .map(|p| format!("the {} playlist", p.name)),
            )
            .collect();
        if !used_by.is_empty() {
            return Err(ApiError::bad(format!(
                "Still used by {}.",
                used_by.join(", ")
            )));
        }
        db::delete_script(&db, &id)?;
        db::save_effect_defaults(&db, &id, &Default::default())?;
    }
    s.app.changed();
    Ok(Json(json!({})))
}

#[derive(Deserialize)]
struct CheckBody {
    kind: ScriptKind,
    source: String,
}

async fn check_script(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<CheckBody>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let result = tokio::task::spawn_blocking(move || {
        Scripts::check(&body.source, body.kind == ScriptKind::Transition)
    })
    .await
    .map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(match result {
        Ok((meta, took)) => {
            json!({ "ok": true, "meta": meta, "frameMs": took.as_secs_f64() * 1000.0 })
        }
        Err(e) => json!({ "ok": false, "error": e }),
    }))
}

async fn generate(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<ai::Request>,
) -> Result<Json<ai::Reply>> {
    s.user(&headers)?;
    let ai = s
        .app
        .ai
        .clone()
        .ok_or_else(|| ApiError::bad("AI writing is not set up (no GLIMMER_AI_URL)."))?;
    if body.prompt.trim().is_empty() {
        return Err(ApiError::bad("Describe what you'd like to see."));
    }
    Ok(Json(blocking(move || ai.generate(&body)).await?))
}

fn ai_of(s: &Server) -> Result<ai::Ai> {
    s.app
        .ai
        .clone()
        .ok_or_else(|| ApiError::bad("AI is not set up (no GLIMMER_AI_URL)."))
}

/// An effect's current code and what it declares.
fn effect_of(
    db: &rusqlite::Connection,
    id: &str,
) -> std::result::Result<(String, crate::script::Meta), String> {
    let info = db::script(db, id)?
        .filter(|i| i.kind == ScriptKind::Effect)
        .ok_or_else(|| format!("No effect called {id}."))?;
    let source = db::script_source(db, id, None)?
        .ok_or_else(|| format!("No effect called {id}."))?
        .source;
    Ok((source, info.meta))
}

/// A look's params as an object (`null` and the like mean the defaults).
fn params_object(params: &Value) -> Value {
    if params.is_object() {
        params.clone()
    } else {
        json!({})
    }
}

/// Has the AI name a preset in the background; it keeps its name until
/// then, and keeps it for good when naming fails.
async fn name_preset(
    State(s): S,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let ai = ai_of(&s)?;
    let preset = db::presets(&*s.app.db()?)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| ApiError::not_found("The preset"))?;
    let app = s.app.clone();
    tokio::task::spawn_blocking(move || match name_in_background(&app, &ai, &preset) {
        Ok(name) => tracing::info!("the AI named preset {} {name:?}", preset.id),
        Err(e) => tracing::warn!(
            "the AI could not name preset {}, so it stays {:?}: {e}",
            preset.id,
            preset.name
        ),
    });
    Ok(Json(json!({ "naming": true })))
}

fn name_in_background(
    app: &crate::app::App,
    ai: &ai::Ai,
    preset: &Preset,
) -> std::result::Result<String, String> {
    let (source, meta) = effect_of(&*app.db()?, &preset.look.script_id)?;
    let params = params_object(&preset.look.params);
    let colors = crate::script::full_colors(&meta, &preset.look.colors);
    let png = ai
        .sends_images()
        .then(|| crate::preview::look_png(&source, &params, &colors))
        .and_then(|r| {
            r.inspect_err(|e| tracing::warn!("drawing a preset: {e}"))
                .ok()
        });
    let info = ai::LookInfo {
        source: &source,
        meta: &meta,
        params: &params,
        colors: &colors,
    };
    let name = ai.name_look(&info, png.as_deref())?;
    let db = app.db()?;
    let presets = db::presets(&db)?;
    let mut current = presets
        .iter()
        .find(|p| p.id == preset.id)
        .cloned()
        .ok_or("it was deleted meanwhile")?;
    if current.name != preset.name {
        return Err(format!("it was renamed {:?} meanwhile", current.name));
    }
    let others = presets
        .iter()
        .filter(|p| p.id != preset.id)
        .map(|p| p.name.as_str());
    current.name = proposals::unique_name(&name, others);
    db::save_preset(&db, &current)?;
    drop(db);
    app.changed();
    Ok(current.name)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SuggestBody {
    script_id: String,
    prompt: String,
    #[serde(default)]
    params: Value,
    #[serde(default)]
    colors: Vec<String>,
}

/// Looks the AI proposes for an effect. Nothing is saved or applied.
async fn suggest_looks(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<SuggestBody>,
) -> Result<Json<Value>> {
    s.user(&headers)?;
    let ai = ai_of(&s)?;
    if body.prompt.trim().is_empty() {
        return Err(ApiError::bad(
            "Say what you'd like, e.g. warmer and slower.",
        ));
    }
    let (source, meta, presets) = {
        let db = s.app.db()?;
        let (source, meta) = effect_of(&db, &body.script_id)?;
        (source, meta, db::presets(&db)?)
    };
    let looks = blocking(move || {
        let params = params_object(&body.params);
        let colors = crate::script::full_colors(&meta, &body.colors);
        let info = ai::LookInfo {
            source: &source,
            meta: &meta,
            params: &params,
            colors: &colors,
        };
        ai.suggest_looks(&info, body.prompt.trim(), |proposed| {
            proposals::fit_looks(&meta, proposed, &colors, &presets)
        })
    })
    .await?;
    Ok(Json(json!({ "looks": looks })))
}

#[derive(Deserialize)]
struct PromptBody {
    prompt: String,
}

/// A playlist the AI proposes, with any new presets it needs, checked
/// against what exists. Nothing is saved.
async fn ai_playlist(
    State(s): S,
    headers: HeaderMap,
    Json(body): Json<PromptBody>,
) -> Result<Json<proposals::PlaylistProposal>> {
    s.user(&headers)?;
    let ai = ai_of(&s)?;
    if body.prompt.trim().is_empty() {
        return Err(ApiError::bad("Describe the playlist you'd like."));
    }
    let catalog = {
        let db = s.app.db()?;
        let scripts = db::scripts(&db)?;
        let of = |kind: ScriptKind| {
            scripts
                .iter()
                .filter(|i| i.kind == kind)
                .map(|i| (i.id.clone(), i.meta.clone()))
                .collect()
        };
        proposals::Catalog {
            effects: of(ScriptKind::Effect),
            transitions: of(ScriptKind::Transition),
            presets: db::presets(&db)?,
            playlist_names: db::playlists(&db)?.into_iter().map(|p| p.name).collect(),
        }
    };
    Ok(Json(
        blocking(move || ai.playlist(body.prompt.trim(), &catalog)).await?,
    ))
}

async fn effect_docs(State(s): S, headers: HeaderMap) -> Result<String> {
    s.user(&headers)?;
    Ok(include_str!("../../docs/effects.md").to_string())
}

#[derive(Deserialize)]
struct UploadQuery {
    name: Option<String>,
}

/// Stores an uploaded GIF/PNG/JPEG and creates an effect that plays it.
async fn upload_image(
    State(s): S,
    headers: HeaderMap,
    axum::extract::Query(q): axum::extract::Query<UploadQuery>,
    body: axum::body::Bytes,
) -> Result<Json<db::ScriptInfo>> {
    let user = s.user(&headers)?;
    let app = s.app.clone();
    let info = blocking(move || {
        let asset = crate::images::decode(&body)?;
        let name = q
            .name
            .map(|n| {
                n.trim()
                    .trim_end_matches(".gif")
                    .trim_end_matches(".png")
                    .to_string()
            })
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| "Image".into());
        let id = format!("img-{}", &crate::web::token()[..10]);
        let db = app.db()?;
        crate::images::save(&db, &id, &name, &asset)?;
        let script_id = db::new_script_id(&db, &name)?;
        let source = crate::images::effect_source(&id, &name);
        db::save_script(
            &db,
            &script_id,
            ScriptKind::Effect,
            &source,
            "Created from an image",
            &user,
            false,
        )
    })
    .await?;
    s.app.changed();
    Ok(Json(info))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn device() -> Device {
        let mut d = new_device(
            "Stairs",
            "192.0.2.1",
            true,
            crate::model::DeviceKind::Twinkly,
        );
        d.led_count = 20;
        d
    }

    fn lights() -> Vec<Fixture> {
        vec![
            new_fixture("Lower", &device(), 0, 9, 1),
            new_fixture("Upper", &device(), 9, 11, 2),
        ]
    }

    fn range(id: &str, start: usize, count: usize) -> RangeEdit {
        RangeEdit {
            id: id.into(),
            start,
            count,
        }
    }

    fn plan(edit: LightsEdit) -> std::result::Result<(Vec<Fixture>, Option<Fixture>), String> {
        plan_lights(&device(), &lights(), &edit, 3)
    }

    #[test]
    fn moves_a_boundary_in_one_step() {
        let (changed, created) = plan(LightsEdit {
            ranges: vec![range("Lower", 0, 10), range("Upper", 10, 10)],
            ..Default::default()
        })
        .unwrap();
        assert_eq!(
            changed
                .iter()
                .map(|f| (f.start, f.count))
                .collect::<Vec<_>>(),
            [(0, 10), (10, 10)]
        );
        assert!(created.is_none());
        // Growing one light on its own would overlap the other.
        let err = plan(LightsEdit {
            ranges: vec![range("Lower", 0, 10)],
            ..Default::default()
        })
        .unwrap_err();
        assert_eq!(err, "Lower and Upper would share LEDs 9–9.");
    }

    #[test]
    fn splits_and_merges() {
        let (changed, created) = plan(LightsEdit {
            ranges: vec![range("Upper", 9, 5)],
            create: Some(range("Top", 14, 6)),
            ..Default::default()
        })
        .unwrap();
        assert_eq!(changed[0].count, 5);
        let created = created.unwrap();
        assert_eq!(
            (created.id.as_str(), created.start, created.count),
            ("Top", 14, 6)
        );
        assert_eq!(created.device_id, device().id);

        let (changed, _) = plan(LightsEdit {
            ranges: vec![range("Lower", 0, 20)],
            remove: vec!["Upper".into()],
            ..Default::default()
        })
        .unwrap();
        assert_eq!(changed[0].count, 20);
    }

    #[test]
    fn rejects_bad_edits() {
        let err = |edit| plan(edit).unwrap_err();
        assert_eq!(
            err(LightsEdit {
                ranges: vec![range("Lower", 0, 0), range("Upper", 0, 20)],
                ..Default::default()
            }),
            "A light needs at least one LED."
        );
        assert!(
            err(LightsEdit {
                ranges: vec![range("Upper", 9, 12)],
                ..Default::default()
            })
            .contains("don't exist")
        );
        assert_eq!(
            err(LightsEdit {
                ranges: vec![range("Other", 0, 1)],
                ..Default::default()
            }),
            "Other isn't a light on Stairs."
        );
        assert!(
            err(LightsEdit {
                create: Some(range("Lower", 0, 1)),
                ..Default::default()
            })
            .contains("already exists")
        );
        assert!(
            err(LightsEdit {
                ranges: vec![range("Upper", 9, 11)],
                remove: vec!["Upper".into()],
                ..Default::default()
            })
            .contains("both")
        );
        assert_eq!(err(LightsEdit::default()), "Nothing to change.");
    }
}
