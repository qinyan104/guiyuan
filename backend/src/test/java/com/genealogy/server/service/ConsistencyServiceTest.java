package com.genealogy.server.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.ConsistencyReport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class ConsistencyServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private JdbcTemplate jdbc;
    private ConsistencyService consistencyService;

    @BeforeEach
    void setUp() throws Exception {
        DriverManagerDataSource dataSource = new DriverManagerDataSource();
        dataSource.setDriverClassName("org.h2.Driver");
        dataSource.setUrl("jdbc:h2:mem:consistency-" + UUID.randomUUID() + ";MODE=MySQL;DB_CLOSE_DELAY=-1");
        dataSource.setUsername("sa");
        dataSource.setPassword("");
        jdbc = new JdbcTemplate(dataSource);
        createSchema();
        consistencyService = new ConsistencyService(jdbc);
        loadAdversarialFixture();
    }

    @Test
    void reportsOnlyTheBranchDisconnectedFromTheFocusFamily() {
        ConsistencyReport report = consistencyService.runCheck(1L);

        List<String> disconnectedPersonIds = report.getIssues().stream()
                .filter(issue -> "disconnected_person".equals(issue.type))
                .map(issue -> issue.personId)
                .toList();

        assertThat(disconnectedPersonIds).containsExactlyInAnyOrder("p17", "p18", "p19");
        assertThat(disconnectedPersonIds).doesNotContain("p4", "p8", "p20");
    }

    @Test
    void reportsCompatibleDuplicatePairsAndIgnoresPlaceholderNames() {
        long familyDbId = jdbc.queryForObject(
                "SELECT id FROM families WHERE publication_id = ? AND family_id = ?", Long.class, 1L, "f11");
        addReachablePerson(familyDbId, "p22", "周景安", "male", 1976);
        addReachablePerson(familyDbId, "p23", "周景安", "female", 1975);
        addReachablePerson(familyDbId, "p24", "周景安", "male", 1980);
        addReachablePerson(familyDbId, "p25", " 周景安 ", "unknown", null);
        addReachablePerson(familyDbId, "p26", "待命名儿子", "male", 1970);
        addReachablePerson(familyDbId, "p27", "待命名儿子", "male", 1970);
        addReachablePerson(familyDbId, "p28", "未命名", "female", 1960);
        addReachablePerson(familyDbId, "p29", "未命名", "female", 1960);

        jdbc.update("INSERT INTO publications (id, focus_family_id) VALUES (?, ?)", 2L, null);
        jdbc.update("INSERT INTO persons (publication_id, person_id, name, gender, birth_year) "
                        + "VALUES (?, ?, ?, ?, ?)",
                2L, "p30", "周景安", "male", 1975);

        ConsistencyReport report = consistencyService.runCheck();

        List<ConsistencyReport.Issue> duplicateIssues = report.getIssues().stream()
                .filter(issue -> "potential_duplicate".equals(issue.type))
                .toList();
        Set<String> duplicatePairs = duplicateIssues.stream()
                .map(issue -> objectMapper.<JsonNode>valueToTree(issue))
                .map(this::canonicalPair)
                .collect(Collectors.toSet());

        assertThat(duplicatePairs).containsExactlyInAnyOrder(
                "p21:p22", "p21:p25", "p22:p25", "p23:p25", "p24:p25");
        assertThat(duplicateIssues).allSatisfy(issue -> assertThat(
                        objectMapper.<JsonNode>valueToTree(issue).path("relatedPersonName").asText().strip())
                .isEqualTo("周景安"));
    }

    @Test
    void keepsExistingIssueJsonFieldsUnchanged() {
        ConsistencyReport report = new ConsistencyReport();
        report.addIssue("orphan", "p1", "周氏", "该人物不属于任何家庭");

        JsonNode json = objectMapper.valueToTree(report);
        List<String> reportFields = sortedFieldNames(json);
        List<String> issueFields = sortedFieldNames(json.path("issues").get(0));

        assertThat(reportFields).containsExactly("issues", "totalIssues");
        assertThat(issueFields).containsExactly("detail", "personId", "personName", "type");
    }

    private List<String> sortedFieldNames(JsonNode node) {
        List<String> fields = new ArrayList<>();
        node.fieldNames().forEachRemaining(fields::add);
        return fields.stream().sorted().toList();
    }

    private String canonicalPair(JsonNode issue) {
        String personId = issue.path("personId").asText();
        String relatedPersonId = issue.path("relatedPersonId").asText();
        return personId.compareTo(relatedPersonId) <= 0
                ? personId + ":" + relatedPersonId
                : relatedPersonId + ":" + personId;
    }

    private void createSchema() {
        jdbc.execute("CREATE TABLE publications (id BIGINT PRIMARY KEY, focus_family_id VARCHAR(20))");
        jdbc.execute("CREATE TABLE persons ("
                + "id BIGINT AUTO_INCREMENT PRIMARY KEY, publication_id BIGINT NOT NULL, person_id VARCHAR(20) NOT NULL, "
                + "name VARCHAR(100) NOT NULL, gender VARCHAR(10), birth VARCHAR(50), birth_year INT, death VARCHAR(50), deceased BOOLEAN)");
        jdbc.execute("CREATE TABLE families ("
                + "id BIGINT AUTO_INCREMENT PRIMARY KEY, publication_id BIGINT NOT NULL, family_id VARCHAR(20) NOT NULL)");
        jdbc.execute("CREATE TABLE family_members ("
                + "id BIGINT AUTO_INCREMENT PRIMARY KEY, family_db_id BIGINT NOT NULL, person_db_id BIGINT NOT NULL, role VARCHAR(10) NOT NULL)");
    }

    private void loadAdversarialFixture() throws Exception {
        try (InputStream fixture = getClass().getResourceAsStream(
                "/fixtures/adversarial-chinese-genealogy.json")) {
            JsonNode root = objectMapper.readTree(fixture);
            jdbc.update("INSERT INTO publications (id, focus_family_id) VALUES (?, ?)",
                    1L, root.path("focusFamilyId").asText());

            Map<String, Long> personDbIds = new HashMap<>();
            root.path("people").fields().forEachRemaining(entry -> {
                JsonNode person = entry.getValue();
                jdbc.update("INSERT INTO persons "
                                + "(publication_id, person_id, name, gender, birth, birth_year, death, deceased) "
                                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        1L,
                        entry.getKey(),
                        person.path("name").asText(),
                        person.path("gender").asText("unknown"),
                        person.path("birth").isMissingNode() || person.path("birth").isNull()
                                ? null : person.path("birth").asText(),
                        person.path("birthYear").isNumber() ? person.path("birthYear").asInt() : null,
                        person.path("death").isMissingNode() || person.path("death").isNull()
                                ? null : person.path("death").asText(),
                        person.path("deceased").isBoolean() ? person.path("deceased").asBoolean() : null);
                personDbIds.put(entry.getKey(), jdbc.queryForObject(
                        "SELECT id FROM persons WHERE publication_id = ? AND person_id = ?", Long.class,
                        1L, entry.getKey()));
            });

            Map<String, Long> familyDbIds = new HashMap<>();
            root.path("families").fields().forEachRemaining(entry -> {
                jdbc.update("INSERT INTO families (publication_id, family_id) VALUES (?, ?)", 1L, entry.getKey());
                familyDbIds.put(entry.getKey(), jdbc.queryForObject(
                        "SELECT id FROM families WHERE publication_id = ? AND family_id = ?", Long.class,
                        1L, entry.getKey()));
            });
            root.path("families").fields().forEachRemaining(entry -> {
                long familyDbId = familyDbIds.get(entry.getKey());
                insertMembers(familyDbId, entry.getValue().path("adults"), "adult", personDbIds);
                insertMembers(familyDbId, entry.getValue().path("children"), "child", personDbIds);
            });
        }
    }

    private void insertMembers(long familyDbId, JsonNode members, String role, Map<String, Long> personDbIds) {
        members.forEach(member -> jdbc.update("INSERT INTO family_members (family_db_id, person_db_id, role) "
                        + "VALUES (?, ?, ?)", familyDbId, personDbIds.get(member.asText()), role));
    }

    private void addReachablePerson(long familyDbId, String personId, String name, String gender, Integer birthYear) {
        jdbc.update("INSERT INTO persons (publication_id, person_id, name, gender, birth_year) VALUES (?, ?, ?, ?, ?)",
                1L, personId, name, gender, birthYear);
        long personDbId = jdbc.queryForObject(
                "SELECT id FROM persons WHERE publication_id = ? AND person_id = ?", Long.class, 1L, personId);
        jdbc.update("INSERT INTO family_members (family_db_id, person_db_id, role) VALUES (?, ?, ?)",
                familyDbId, personDbId, "adult");
    }
}
