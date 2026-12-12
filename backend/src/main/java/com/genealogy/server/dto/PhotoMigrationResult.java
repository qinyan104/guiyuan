package com.genealogy.server.dto;

/** 存量照片迁移结果：本次迁移条数与迁移后仍留在数据库 BLOB 中的条数。 */
public record PhotoMigrationResult(int migrated, long remaining) {
}
