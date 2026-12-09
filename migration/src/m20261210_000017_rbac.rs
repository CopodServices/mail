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
            "CREATE TABLE IF NOT EXISTS roles (
                id uuid PRIMARY KEY,
                name varchar NOT NULL UNIQUE,
                permissions jsonb NOT NULL DEFAULT '[]',
                system boolean NOT NULL DEFAULT false,
                owner_mailbox_id uuid NULL REFERENCES mailboxes(id) ON DELETE SET NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            )",
            "CREATE TABLE IF NOT EXISTS role_grants (
                id uuid PRIMARY KEY,
                mailbox_id uuid NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
                role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                all_domains boolean NOT NULL DEFAULT false,
                domains jsonb NOT NULL DEFAULT '[]',
                granted_by uuid NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (mailbox_id, role_id)
            )",
            "CREATE INDEX IF NOT EXISTS idx_role_grants_mailbox ON role_grants (mailbox_id)",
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
        Ok(())
    }
}
