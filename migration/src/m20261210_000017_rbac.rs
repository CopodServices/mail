use sea_orm_migration::prelude::*;
use sea_orm_migration::sea_orm::ConnectionTrait;

/// Roles, grants, API keys and the audit trail for the admin area.
#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let conn = manager.get_connection();
        for statement in [
            "ALTER TABLE domains ADD COLUMN IF NOT EXISTS quota_bytes bigint NOT NULL DEFAULT 0",
            "ALTER TABLE domains ADD COLUMN IF NOT EXISTS max_mailboxes integer NOT NULL DEFAULT 0",
            "CREATE TABLE IF NOT EXISTS users (
                id uuid PRIMARY KEY,
                login varchar NOT NULL UNIQUE,
                password_hash varchar NOT NULL,
                active boolean NOT NULL DEFAULT true,
                display_name varchar NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            )",
            "ALTER TABLE mailboxes ADD COLUMN IF NOT EXISTS user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL",
            // Every existing mailbox becomes the user that owns it: the address is the
            // login and the password hash moves over. Nobody is made an admin here.
            "INSERT INTO users (id, login, password_hash, active, created_at, updated_at)
             SELECT gen_random_uuid(), address, password_hash, true, now(), now()
             FROM mailboxes WHERE user_id IS NULL
             ON CONFLICT (login) DO NOTHING",
            "UPDATE mailboxes m SET user_id = u.id FROM users u
             WHERE u.login = m.address AND m.user_id IS NULL",
            "ALTER TABLE mailboxes ALTER COLUMN user_id SET NOT NULL",
            "ALTER TABLE mailboxes DROP COLUMN IF EXISTS password_hash",
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_mailboxes_user ON mailboxes (user_id)",
            "CREATE TABLE IF NOT EXISTS roles (
                id uuid PRIMARY KEY,
                name varchar NOT NULL UNIQUE,
                permissions jsonb NOT NULL DEFAULT '[]',
                system boolean NOT NULL DEFAULT false,
                owner_user_id uuid NULL REFERENCES users(id) ON DELETE SET NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            )",
            "CREATE TABLE IF NOT EXISTS role_grants (
                id uuid PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                all_domains boolean NOT NULL DEFAULT false,
                domains jsonb NOT NULL DEFAULT '[]',
                granted_by uuid NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (user_id, role_id)
            )",
            "CREATE INDEX IF NOT EXISTS idx_role_grants_user ON role_grants (user_id)",
            "CREATE TABLE IF NOT EXISTS api_keys (
                id uuid PRIMARY KEY,
                name varchar NOT NULL,
                prefix varchar NOT NULL,
                key_hash varchar NOT NULL UNIQUE,
                role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                all_domains boolean NOT NULL DEFAULT false,
                domains jsonb NOT NULL DEFAULT '[]',
                created_by uuid NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                last_used_at timestamptz NULL,
                revoked_at timestamptz NULL
            )",
            "CREATE TABLE IF NOT EXISTS audit_logs (
                id uuid PRIMARY KEY,
                actor varchar NOT NULL,
                action varchar NOT NULL,
                target varchar NOT NULL,
                domain varchar NULL,
                detail jsonb NULL,
                ip varchar NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )",
            "CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC, id DESC)",
            "CREATE INDEX IF NOT EXISTS idx_audit_logs_domain ON audit_logs (domain)",
        ] {
            conn.execute_unprepared(statement).await?;
        }
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        let conn = manager.get_connection();
        for table in ["audit_logs", "api_keys", "role_grants", "roles"] {
            conn.execute_unprepared(&format!("DROP TABLE IF EXISTS {table}"))
                .await?;
        }
        conn.execute_unprepared(
            "ALTER TABLE mailboxes ADD COLUMN IF NOT EXISTS password_hash varchar NOT NULL DEFAULT ''",
        )
        .await?;
        conn.execute_unprepared(
            "UPDATE mailboxes m SET password_hash = u.password_hash FROM users u WHERE u.id = m.user_id",
        )
        .await?;
        conn.execute_unprepared("ALTER TABLE mailboxes DROP COLUMN IF EXISTS user_id")
            .await?;
        conn.execute_unprepared("DROP TABLE IF EXISTS users")
            .await?;
        Ok(())
    }
}
