package com.genealogy.server.integration;

import com.genealogy.server.config.GlobalExceptionHandler;
import com.genealogy.server.dto.ApiResponse;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PublicationService;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

/**
 * MySQL 8 实库守护：只带 {@code mysql} 标签，默认测试档（H2）不跑；用 {@code ./mvnw test -Pmysql-it} 并设置
 * {@code DB_URL=jdbc:mysql://...} 时运行（CI 的 backend job 已提供 MySQL 8 service）。
 * 覆盖 H2 无法暴露的迁移列类型、唯一约束和 MySQL 1062 错误码映射。
 */
@Tag("mysql")
@SpringBootTest(properties = {
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true",
        "spring.flyway.locations=classpath:db/migration",
        "spring.flyway.baseline-on-migrate=true",
        "server.address=127.0.0.1",
        "app.jwt.secret=kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
        "app.cors.allowed-origins=http://localhost:5173",
        "app.upload.dir=target/mysql-test-uploads"
})
@EnabledIfEnvironmentVariable(named = "DB_URL", matches = "jdbc:mysql:.*")
class MySqlSchemaAndConstraintIntegrationTest {

    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private PublicationRepository publicationRepository;
    @Autowired private PersonRepository personRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private PublicationService publicationService;

    @Test
    void mysqlSchemaUsesLongTextForBranchBaseline() {
        String columnType = jdbcTemplate.queryForObject(
                "SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS "
                        + "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'publications' AND COLUMN_NAME = 'branch_base_json'",
                String.class);
        assertThat(columnType).isEqualToIgnoringCase("longtext");
    }

    @Test
    void mysqlAcceptsLargeBranchBaselineAndMapsUniqueViolationToConflict() {
        Publication publication = new Publication();
        long userId = userRepository.findByUsername("root").orElseThrow().getId();
        publication.setUserId(userId);
        publication.setTitle("mysql-probe-" + UUID.randomUUID());
        StringBuilder base = new StringBuilder("{\"p1\":{\"note\":\"");
        base.append("x".repeat(70000));
        base.append("\"}}");
        publication.setBranchBaseJson(base.toString());
        publication = publicationRepository.saveAndFlush(publication);
        long publicationId = publication.getId();
        try {
            Publication reloaded = publicationRepository.findById(publicationId).orElseThrow();
            assertThat(reloaded.getBranchBaseJson().length()).isEqualTo(base.length());

            Person first = new Person();
            first.setPublicationId(publicationId);
            first.setPersonId("p1");
            first.setName("原始");
            first.setGender("unknown");
            first.setIsMountPoint(false);
            first.setDeceased(false);
            personRepository.saveAndFlush(first);

            Person duplicate = new Person();
            duplicate.setPublicationId(publicationId);
            duplicate.setPersonId("p1");
            duplicate.setName("重复");
            duplicate.setGender("unknown");
            duplicate.setIsMountPoint(false);
            duplicate.setDeceased(false);
            DataIntegrityViolationException error = catchThrowableOfType(
                    () -> personRepository.saveAndFlush(duplicate), DataIntegrityViolationException.class);
            assertThat(error).isNotNull();
            ResponseEntity<ApiResponse<Void>> response = new GlobalExceptionHandler().handleDataIntegrity(error);
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
            assertThat(response.getBody()).isNotNull();
            assertThat(response.getBody().getCode()).isEqualTo(409);
        } finally {
            publicationService.deletePublication(publicationId);
        }
    }
}
