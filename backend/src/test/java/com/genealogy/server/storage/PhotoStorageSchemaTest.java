package com.genealogy.server.storage;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSetMetaData;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class PhotoStorageSchemaTest {
    @Test
    void v26PreservesLegacyBlobAndAllowsExternalRowsInH2MySqlMode() throws Exception {
        String url = "jdbc:h2:mem:photo_schema_" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1";
        try (Connection connection = DriverManager.getConnection(url, "sa", "")) {
            try (var statement = connection.createStatement()) {
                statement.execute("CREATE TABLE photos (id BIGINT PRIMARY KEY, data LONGBLOB NOT NULL)");
                statement.execute("INSERT INTO photos (id, data) VALUES (1, X'010203')");
            }
            Flyway flyway = Flyway.configure().dataSource(url, "sa", "")
                    .baselineOnMigrate(true).baselineVersion("25").target("26").load();
            assertThat(flyway.migrate().migrationsExecuted).isEqualTo(1);
            try (var result = connection.createStatement().executeQuery(
                    "SELECT data, storage_key, sha256, size_bytes FROM photos WHERE id = 1")) {
                assertThat(result.next()).isTrue();
                assertThat(result.getBytes("data")).containsExactly(1, 2, 3);
                assertThat(result.getString("storage_key")).isNull();
                assertThat(result.getString("sha256")).isNull();
                assertThat(result.getObject("size_bytes")).isNull();
                assertThat(result.getMetaData().isNullable(1)).isEqualTo(ResultSetMetaData.columnNullable);
            }
            try (var statement = connection.createStatement()) {
                statement.execute("INSERT INTO photos (id, data, storage_key, sha256, size_bytes) "
                        + "VALUES (2, NULL, 'photos/ab/cd/test.bin', '" + "a".repeat(64) + "', 3)");
            }
            boolean indexed = false;
            try (var indexes = connection.getMetaData().getIndexInfo(null, null, "PHOTOS", false, false)) {
                while (indexes.next()) {
                    if ("idx_photos_storage_key".equalsIgnoreCase(indexes.getString("INDEX_NAME"))) indexed = true;
                }
            }
            assertThat(indexed).isTrue();
            assertThat(flyway.migrate().migrationsExecuted).isZero();
            try (var statement = connection.createStatement()) {
                statement.execute("DROP ALL OBJECTS");
            }
        }
    }
}
