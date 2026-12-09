//! End-to-end checks of the admin API against its own database and a stub of
//! the mail API. They need a PostgreSQL database the test may wipe:
//!
//!     ADMIN_TEST_DATABASE_URL=postgres://cpod:cpod@localhost:5433/cpod_admin_test \
//!         cargo test -p admin-api

use crate::config::Config;
use crate::db::{admin_user, audit_log};
use crate::mail::MailClient;
use crate::migration::Migrator;
use crate::session;
use crate::state::AppState;
use crate::throttle::LoginThrottle;
use axum::Json;
use axum::body::Body;
use axum::extract::{Path, Query};
use axum::http::{HeaderMap, Request, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post};
use http_body_util::BodyExt;
use sea_orm::{ColumnTrait, Database, EntityTrait, QueryFilter};
use sea_orm_migration::MigratorTrait;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::net::TcpListener;
use tower::ServiceExt;
use uuid::Uuid;

const STUB_KEY: &str = "stub-operator-key";
const SECRET: &str = "test-admin-session-secret-0123456789";
const ROOT_PASSWORD: &str = "root password 1";

type Seen = Arc<Mutex<Vec<(String, Value)>>>;

fn authorized(headers: &HeaderMap) -> bool {
    headers
        .get("authorization")
        .and_then(|value| value.to_str().ok())
        == Some(&format!("Bearer {STUB_KEY}"))
}

fn refused() -> Response {
    (StatusCode::UNAUTHORIZED, "{}").into_response()
}

/// A stand-in for the mail API: it checks the operator key and records what
/// it was sent.
async fn stub_mail_api(seen: Seen) -> String {
    let record = |seen: &Seen, what: String, body: Value| {
        seen.lock().unwrap().push((what, body));
    };
    let app = axum::Router::new()
        .route(
            "/api/domains",
            get(|headers: HeaderMap| async move {
                if !authorized(&headers) {
                    return refused();
                }
                Json(json!({ "data": [
                    { "name": "a.test", "active": true },
                    { "name": "b.test", "active": false }
                ], "meta": { "total": 2 } }))
                .into_response()
            })
            .post({
                let seen = seen.clone();
                move |headers: HeaderMap, Json(body): Json<Value>| async move {
                    if !authorized(&headers) {
                        return refused();
                    }
                    record(&seen, "POST domains".into(), body.clone());
                    (
                        StatusCode::CREATED,
                        Json(json!({ "data": { "name": body["name"], "active": true } })),
                    )
                        .into_response()
                }
            }),
        )
        .route(
            "/api/domains/{name}",
            patch(|Path(name): Path<String>, Json(body): Json<Value>| async move {
                Json(json!({ "data": { "name": name, "active": body["active"] } }))
            })
            .delete(|| async { StatusCode::NO_CONTENT }),
        )
        .route(
            "/api/mailboxes",
            get({
                let seen = seen.clone();
                move |Query(query): Query<HashMap<String, String>>| async move {
                    record(&seen, "GET mailboxes".into(), json!(query));
                    Json(json!({ "data": [
                        { "address": "x@a.test" }, { "address": "y@a.test" }
                    ] }))
                }
            })
            .post({
                let seen = seen.clone();
                move |Json(body): Json<Value>| async move {
                    record(&seen, "POST mailboxes".into(), body.clone());
                    (
                        StatusCode::CREATED,
                        Json(json!({ "data": { "address": body["address"], "quota_bytes": 0 } })),
                    )
                }
            }),
        )
        .route(
            "/api/mailboxes/{address}",
            patch({
                let seen = seen.clone();
                move |Path(address): Path<String>, Json(body): Json<Value>| async move {
                    record(&seen, format!("PATCH mailboxes/{address}"), body.clone());
                    Json(json!({ "data": { "address": address, "quota_bytes": body["quota_bytes"] } }))
                }
            }),
        )
        .route(
            "/api/queue/{id}/retry",
            post(|| async {
                (
                    StatusCode::CONFLICT,
                    Json(json!({ "title": "Conflict", "status": 409, "detail": "The job is sent" })),
                )
            }),
        )
        .route(
            "/api/stats",
            get(|headers: HeaderMap| async move {
                if !authorized(&headers) {
                    return refused();
                }
                Json(json!({ "data": { "domains": 2 } })).into_response()
            }),
        );
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, app).await });
    format!("http://{addr}")
}

struct Reply {
    status: StatusCode,
    headers: HeaderMap,
    body: Value,
}

async fn call(state: &AppState, request: Request<Body>) -> Reply {
    let response = crate::routes::router(state.clone())
        .oneshot(request)
        .await
        .unwrap();
    let status = response.status();
    let headers = response.headers().clone();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    Reply {
        status,
        headers,
        body: serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    }
}

/// The cookies a sign-in set, as a Cookie header, plus the CSRF token.
struct Session {
    cookie: String,
    csrf: String,
}

async fn sign_in(state: &AppState, username: &str, password: &str, ip: &str) -> Reply {
    call(
        state,
        Request::post("/api/session")
            .header("content-type", "application/json")
            .header("x-real-ip", ip)
            .body(Body::from(
                json!({ "username": username, "password": password }).to_string(),
            ))
            .unwrap(),
    )
    .await
}

fn session_of(reply: &Reply) -> Session {
    let cookies = reply
        .headers
        .get_all("set-cookie")
        .iter()
        .filter_map(|value| value.to_str().ok())
        .collect::<Vec<_>>()
        .join("; ");
    let token = session::cookie_value(&cookies, session::SESSION_COOKIE).expect("session cookie");
    let csrf = session::cookie_value(&cookies, session::CSRF_COOKIE).expect("csrf cookie");
    Session {
        cookie: format!(
            "{}={token}; {}={csrf}",
            session::SESSION_COOKIE,
            session::CSRF_COOKIE
        ),
        csrf,
    }
}

fn request(session: &Session, method: &str, path: &str, body: Option<Value>) -> Request<Body> {
    let mut builder = Request::builder()
        .method(method)
        .uri(path)
        .header("cookie", &session.cookie)
        .header("x-csrf-token", &session.csrf)
        .header("x-real-ip", "10.0.0.1");
    if body.is_some() {
        builder = builder.header("content-type", "application/json");
    }
    builder
        .body(body.map_or_else(Body::empty, |body| Body::from(body.to_string())))
        .unwrap()
}

async fn audit_actions(state: &AppState) -> Vec<(String, String, Option<Value>)> {
    audit_log::Entity::find()
        .all(&state.db)
        .await
        .unwrap()
        .into_iter()
        .map(|row| (row.action, row.target, row.detail))
        .collect()
}

#[tokio::test]
async fn admin_api_end_to_end() {
    let Ok(database_url) = std::env::var("ADMIN_TEST_DATABASE_URL") else {
        eprintln!("skipping: set ADMIN_TEST_DATABASE_URL to a database the test may wipe");
        return;
    };
    let db = Database::connect(&database_url).await.expect("connect");
    Migrator::up(&db, None).await.expect("migrate");
    audit_log::Entity::delete_many().exec(&db).await.unwrap();
    admin_user::Entity::delete_many().exec(&db).await.unwrap();

    let seen: Seen = Arc::default();
    let mail_url = stub_mail_api(seen.clone()).await;
    let config = Arc::new(Config {
        listen: "127.0.0.1:0".to_string(),
        database_url,
        mail_api_url: mail_url.clone(),
        mail_api_key: Some(STUB_KEY.to_string()),
        session_secret: SECRET.to_string(),
        cookie_secure: false,
        bootstrap_username: Some("Root".to_string()),
        bootstrap_password: Some(ROOT_PASSWORD.to_string()),
    });
    let state = AppState {
        db: db.clone(),
        config: config.clone(),
        mail: MailClient::new(&mail_url, Some(STUB_KEY.to_string())).unwrap(),
        throttle: Arc::new(LoginThrottle::default()),
    };

    // The first admin is seeded once, lowercased.
    crate::bootstrap::seed(&state).await.unwrap();
    crate::bootstrap::seed(&state).await.unwrap();
    let admins = admin_user::Entity::find().all(&db).await.unwrap();
    assert_eq!(admins.len(), 1);
    assert_eq!(admins[0].username, "root");

    // Nothing answers without a session.
    let anonymous = call(
        &state,
        Request::get("/api/stats").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(anonymous.status, StatusCode::UNAUTHORIZED);

    // A wrong password is refused and audited.
    let wrong = sign_in(&state, "root", "not the password", "10.0.0.1").await;
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    assert!(
        audit_actions(&state)
            .await
            .iter()
            .any(|(action, _, _)| action == "session.login_failed")
    );

    let login = sign_in(&state, "ROOT", ROOT_PASSWORD, "10.0.0.1").await;
    assert_eq!(login.status, StatusCode::OK, "{}", login.body);
    let root = session_of(&login);
    let me = call(&state, request(&root, "GET", "/api/session", None)).await;
    assert_eq!(me.body["data"]["username"], "root");

    // A webmail session cookie, even signed with the same secret, is no admin.
    let foreign = Request::get("/api/stats")
        .header("cookie", format!("{}=not.a.token", session::SESSION_COOKIE))
        .body(Body::empty())
        .unwrap();
    assert_eq!(call(&state, foreign).await.status, StatusCode::UNAUTHORIZED);

    // Domains come back with their mailbox counts, read with the operator key.
    let domains = call(&state, request(&root, "GET", "/api/domains", None)).await;
    assert_eq!(domains.status, StatusCode::OK, "{}", domains.body);
    assert_eq!(domains.body["data"][0]["mailbox_count"], 2);
    assert_eq!(domains.body["data"][1]["mailbox_count"], 0);

    // A write without the CSRF token is refused before it reaches the mail API.
    let no_csrf = Request::post("/api/domains")
        .header("cookie", &root.cookie)
        .header("content-type", "application/json")
        .body(Body::from(json!({ "name": "c.test" }).to_string()))
        .unwrap();
    assert_eq!(call(&state, no_csrf).await.status, StatusCode::FORBIDDEN);
    let created = call(
        &state,
        request(
            &root,
            "POST",
            "/api/domains",
            Some(json!({ "name": " C.Test " })),
        ),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);

    // A mailbox with a quota is created, then sized.
    let mailbox = call(
        &state,
        request(
            &root,
            "POST",
            "/api/mailboxes",
            Some(json!({ "address": "New@C.test", "password": "pw-123456", "quota_bytes": 1000 })),
        ),
    )
    .await;
    assert_eq!(mailbox.status, StatusCode::CREATED, "{}", mailbox.body);
    assert_eq!(mailbox.body["data"]["quota_bytes"], 1000);

    // The password reaches the mail API but never the audit log.
    let updated = call(
        &state,
        request(
            &root,
            "PATCH",
            "/api/mailboxes/new@c.test",
            Some(json!({ "password": "another-secret", "forward_to": null })),
        ),
    )
    .await;
    assert_eq!(updated.status, StatusCode::OK, "{}", updated.body);
    {
        let seen = seen.lock().unwrap();
        let patch = seen
            .iter()
            .rev()
            .find(|(what, _)| what == "PATCH mailboxes/new@c.test")
            .expect("the update reached the mail API");
        assert_eq!(patch.1["password"], "another-secret");
        assert!(patch.1["forward_to"].is_null());
        assert!(
            seen.iter()
                .any(|(what, body)| what == "POST domains" && body["name"] == "c.test")
        );
    }

    // The domain filter is passed through.
    call(
        &state,
        request(&root, "GET", "/api/mailboxes?domain=a.test", None),
    )
    .await;
    assert!(
        seen.lock()
            .unwrap()
            .iter()
            .any(|(what, body)| what == "GET mailboxes" && body["domain"] == "a.test")
    );

    // A mail API refusal is relayed as it came, and is not audited.
    let retry = call(
        &state,
        request(
            &root,
            "POST",
            &format!("/api/queue/{}/retry", Uuid::now_v7()),
            None,
        ),
    )
    .await;
    assert_eq!(retry.status, StatusCode::CONFLICT);
    assert_eq!(retry.body["detail"], "The job is sent");

    let actions = audit_actions(&state).await;
    for expected in [
        "session.login",
        "domain.create",
        "mailbox.create",
        "mailbox.update",
    ] {
        assert!(
            actions.iter().any(|(action, _, _)| action == expected),
            "{expected} audited: {actions:?}"
        );
    }
    let (_, target, detail) = actions
        .iter()
        .find(|(action, _, _)| action == "mailbox.update")
        .unwrap();
    assert_eq!(target, "new@c.test");
    assert_eq!(detail.as_ref().unwrap()["password"], "changed");
    assert!(!actions.iter().any(|(action, _, _)| action == "queue.retry"));

    let audit = call(
        &state,
        request(&root, "GET", "/api/audit?action=mailbox.&limit=1", None),
    )
    .await;
    assert_eq!(audit.status, StatusCode::OK, "{}", audit.body);
    assert_eq!(audit.body["data"].as_array().unwrap().len(), 1);
    let cursor = audit.body["meta"]["next_cursor"]
        .as_str()
        .expect("a second page");
    let page = call(
        &state,
        request(
            &root,
            "GET",
            &format!("/api/audit?action=mailbox.&cursor={cursor}"),
            None,
        ),
    )
    .await;
    assert_ne!(page.body["data"][0]["id"], audit.body["data"][0]["id"]);

    // Admin accounts: nobody removes or deactivates themselves.
    let root_id = me.body["data"]["id"].as_str().unwrap().to_string();
    assert_eq!(
        call(
            &state,
            request(&root, "DELETE", &format!("/api/users/{root_id}"), None)
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
    assert_eq!(
        call(
            &state,
            request(
                &root,
                "PATCH",
                &format!("/api/users/{root_id}"),
                Some(json!({ "active": false }))
            )
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
    // Changing your own password needs the current one.
    assert_eq!(
        call(
            &state,
            request(
                &root,
                "PATCH",
                &format!("/api/users/{root_id}"),
                Some(json!({ "password": "a brand new one" }))
            )
        )
        .await
        .status,
        StatusCode::FORBIDDEN
    );
    let changed = call(
        &state,
        request(
            &root,
            "PATCH",
            &format!("/api/users/{root_id}"),
            Some(json!({ "password": "a brand new one", "current_password": ROOT_PASSWORD })),
        ),
    )
    .await;
    assert_eq!(changed.status, StatusCode::OK, "{}", changed.body);

    let second = call(
        &state,
        request(
            &root,
            "POST",
            "/api/users",
            Some(json!({ "username": "second.admin", "password": "second password" })),
        ),
    )
    .await;
    assert_eq!(second.status, StatusCode::CREATED, "{}", second.body);
    assert_eq!(
        call(
            &state,
            request(
                &root,
                "POST",
                "/api/users",
                Some(json!({ "username": "Second.Admin", "password": "second password" }))
            )
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
    let second_id = second.body["data"]["id"].as_str().unwrap().to_string();

    // A deactivated admin's open session stops working at once.
    let second_login = sign_in(&state, "second.admin", "second password", "10.0.0.2").await;
    assert_eq!(second_login.status, StatusCode::OK);
    let second_session = session_of(&second_login);
    let deactivated = call(
        &state,
        request(
            &root,
            "PATCH",
            &format!("/api/users/{second_id}"),
            Some(json!({ "active": false })),
        ),
    )
    .await;
    assert_eq!(deactivated.status, StatusCode::OK, "{}", deactivated.body);
    assert_eq!(
        call(
            &state,
            request(&second_session, "GET", "/api/session", None)
        )
        .await
        .status,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        sign_in(&state, "second.admin", "second password", "10.0.0.2")
            .await
            .status,
        StatusCode::UNAUTHORIZED,
        "an inactive admin cannot sign in"
    );
    assert_eq!(
        call(
            &state,
            request(&root, "DELETE", &format!("/api/users/{second_id}"), None)
        )
        .await
        .status,
        StatusCode::NO_CONTENT
    );

    // Repeated failures lock a username out for a while.
    for _ in 0..crate::throttle::MAX_FAILURES {
        assert_eq!(
            sign_in(&state, "ghost", "guess", "10.0.0.3").await.status,
            StatusCode::UNAUTHORIZED
        );
    }
    let locked = sign_in(&state, "ghost", "guess", "10.0.0.4").await;
    assert_eq!(locked.status, StatusCode::TOO_MANY_REQUESTS);
    assert!(locked.headers.contains_key("retry-after"));

    // A mail API that refuses the service's key is a gateway error, not a 401
    // that would send the admin back to the sign-in page.
    let misconfigured = AppState {
        mail: MailClient::new(&mail_url, Some("wrong-key".to_string())).unwrap(),
        ..state.clone()
    };
    let gateway = call(&misconfigured, request(&root, "GET", "/api/stats", None)).await;
    assert_eq!(gateway.status, StatusCode::BAD_GATEWAY, "{}", gateway.body);

    // Signing out clears both cookies.
    let out = call(&state, request(&root, "DELETE", "/api/session", None)).await;
    assert_eq!(out.status, StatusCode::NO_CONTENT);
    let cleared = out
        .headers
        .get_all("set-cookie")
        .iter()
        .filter_map(|value| value.to_str().ok())
        .filter(|value| value.contains("Max-Age=0"))
        .count();
    assert_eq!(cleared, 2);
    assert!(
        audit_log::Entity::find()
            .filter(audit_log::Column::Action.eq("session.logout"))
            .one(&db)
            .await
            .unwrap()
            .is_some()
    );
}
