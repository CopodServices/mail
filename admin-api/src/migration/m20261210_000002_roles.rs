use sea_orm_migration::prelude::*;

/// Two kinds of admin: a master sees and changes everything, a sub admin only
/// the domains assigned to them. Every existing admin becomes a master.
#[derive(DeriveMigrationName)]
pub struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .get_connection()
            .execute_unprepared(
                "ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS role varchar NOT NULL DEFAULT 'master'",
            )
            .await?;
        manager
            .create_table(
                Table::create()
                    .table(Alias::new("admin_user_domains"))
                    .if_not_exists()
                    .col(
                        ColumnDef::new(Alias::new("admin_user_id"))
                            .uuid()
                            .not_null(),
                    )
                    .col(ColumnDef::new(Alias::new("domain")).string().not_null())
                    .primary_key(
                        Index::create()
                            .col(Alias::new("admin_user_id"))
                            .col(Alias::new("domain")),
                    )
                    .foreign_key(
                        ForeignKey::create()
                            .from(
                                Alias::new("admin_user_domains"),
                                Alias::new("admin_user_id"),
                            )
                            .to(Alias::new("admin_users"), Alias::new("id"))
                            .on_delete(ForeignKeyAction::Cascade),
                    )
                    .to_owned(),
            )
            .await
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .drop_table(
                Table::drop()
                    .table(Alias::new("admin_user_domains"))
                    .if_exists()
                    .to_owned(),
            )
            .await?;
        manager
            .get_connection()
            .execute_unprepared("ALTER TABLE admin_users DROP COLUMN IF EXISTS role")
            .await?;
        Ok(())
    }
}
