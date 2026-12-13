package com.genealogy.server;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

/**
 * H2 schema 守护：便携版 / 桌面版运行在 H2 上，但为了缩短启动时间关闭了运行期的
 * `ddl-auto=validate`（实测约占 7.5 秒）。这里在 CI 中以 validate 启动一次上下文，
 * 保证 `db/migration-h2` 建出的 schema 与实体映射始终一致。
 *
 * 运行：./mvnw test -Dtest=H2SchemaMatchesEntitiesTest
 */
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:schema-guard;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.flyway.enabled=true",
        "spring.flyway.locations=classpath:db/migration-h2",
        "spring.jpa.hibernate.ddl-auto=validate",
        "server.address=127.0.0.1",
        "app.jwt.secret=kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
        "app.cors.allowed-origins=http://localhost:5173",
        "app.upload.dir=target/schema-guard-uploads"
})
class H2SchemaMatchesEntitiesTest {

    @Test
    void h2MigrationsMatchEntityMappings() {
        // 上下文能起来就说明：H2 迁移可执行，且实体映射与 schema 完全一致。
    }
}
