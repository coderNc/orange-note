pub const SCHEMA_VERSION: u32 = 1;

pub const SQLITE_BOOTSTRAP_STATEMENTS: &[&str] = &[
  "create table if not exists vaults (id text primary key, name text not null, path text not null unique, opened_at text not null, note_count integer not null default 0);",
  "create table if not exists notes (id text primary key, vault_id text not null, note_path text not null, title text not null, content_hash text not null, updated_at text not null, foreign key(vault_id) references vaults(id));",
  "create table if not exists note_chunks (id text primary key, note_id text not null, chunk_index integer not null, chunk_text text not null, start_offset integer not null, end_offset integer not null, foreign key(note_id) references notes(id));",
  "create table if not exists attachments (id text primary key, note_path text not null, asset_rel_path text not null, mime text not null, width integer, height integer, hash text not null, source_type text not null, storage_type text not null, remote_url text, sync_status text not null);",
  "create table if not exists index_manifest (id integer primary key check (id = 1), schema_version integer not null, rebuilt_at text not null);",
];


