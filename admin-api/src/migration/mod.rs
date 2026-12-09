//! Migrations for the admin database, applied when the service starts.

use sea_orm_migration::prelude::*;

mod m20261209_000001_init;
mod m20261210_000002_roles;

pub struct Migrator;

#[async_trait::async_trait]
impl MigratorTrait for Migrator {
    fn migrations() -> Vec<Box<dyn MigrationTrait>> {
        vec![
            Box::new(m20261209_000001_init::Migration),
            Box::new(m20261210_000002_roles::Migration),
        ]
    }

    /// Its own bookkeeping table, so pointing the service at a database that
    /// already holds another migrator's history can never mix the two.
    fn migration_table_name() -> DynIden {
        Alias::new("admin_seaql_migrations").into_iden()
    }
}
