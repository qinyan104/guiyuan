package com.genealogy.server.service;

import com.genealogy.server.dto.ConsistencyReport;
import com.genealogy.server.util.DateTextParser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
public class ConsistencyService {

    private final JdbcTemplate jdbc;

    private record PublicationFocus(long publicationId, String familyId) {}
    private record PersonReference(long databaseId, String personId, String name) {}
    private record DuplicateCandidate(long publicationId, String personId, String name,
                                      String gender, Integer birthYear) {}
    private record DuplicateGroupKey(long publicationId, String normalizedName) {}

    private static final class FamilyTraversal {
        private final long databaseId;
        private final Set<Long> memberPersonIds = new LinkedHashSet<>();
        private final Set<Long> adultPersonIds = new LinkedHashSet<>();

        private FamilyTraversal(long databaseId) {
            this.databaseId = databaseId;
        }
    }

    public ConsistencyService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public ConsistencyReport runCheck() {
        return runCheck(null);
    }

    public ConsistencyReport runCheck(Long publicationId) {
        ConsistencyReport report = new ConsistencyReport();

        checkOrphanPersons(report, publicationId);
        checkDateConflicts(report, publicationId);
        checkLifeStatusConflicts(report, publicationId);
        checkEmptyFamilies(report, publicationId);
        checkPotentialDuplicatePeople(report, publicationId);
        checkDisconnectedPeople(report, publicationId);

        report.setTotalIssues(report.getIssues().size());
        return report;
    }

    private void checkPotentialDuplicatePeople(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? "SELECT id, publication_id, person_id, name, gender, birth, birth_year "
                        + "FROM persons WHERE publication_id = ? ORDER BY person_id"
                : "SELECT id, publication_id, person_id, name, gender, birth, birth_year "
                        + "FROM persons WHERE publication_id IS NOT NULL ORDER BY publication_id, person_id";
        List<DuplicateCandidate> candidates = new ArrayList<>();
        org.springframework.jdbc.core.RowCallbackHandler handler = rs -> {
            String name = rs.getString("name");
            String normalizedName = normalizePersonName(name);
            if (normalizedName.isEmpty() || isPlaceholderName(normalizedName)) {
                return;
            }
            Integer birthYear = rs.getObject("birth_year", Integer.class);
            if (birthYear == null) {
                birthYear = DateTextParser.extractYear(rs.getString("birth")).orElse(null);
            }
            candidates.add(new DuplicateCandidate(
                    rs.getLong("publication_id"), rs.getString("person_id"), name,
                    rs.getString("gender"), birthYear));
        };
        if (publicationId != null) {
            jdbc.query(sql, handler, publicationId);
        } else {
            jdbc.query(sql, handler);
        }

        Map<DuplicateGroupKey, List<DuplicateCandidate>> candidatesByName = new LinkedHashMap<>();
        for (DuplicateCandidate candidate : candidates) {
            String normalizedName = normalizePersonName(candidate.name());
            DuplicateGroupKey key = new DuplicateGroupKey(candidate.publicationId(), normalizedName);
            candidatesByName.computeIfAbsent(key, ignored -> new ArrayList<>()).add(candidate);
        }

        for (List<DuplicateCandidate> sameNameCandidates : candidatesByName.values()) {
            for (int firstIndex = 0; firstIndex < sameNameCandidates.size(); firstIndex++) {
                DuplicateCandidate first = sameNameCandidates.get(firstIndex);
                for (int secondIndex = firstIndex + 1; secondIndex < sameNameCandidates.size(); secondIndex++) {
                    DuplicateCandidate second = sameNameCandidates.get(secondIndex);
                    if (areCompatibleGenders(first.gender(), second.gender())
                            && areCompatibleBirthYears(first.birthYear(), second.birthYear())) {
                        report.addRelatedPersonIssue("potential_duplicate", first.personId(), first.name(),
                                second.personId(), second.name(),
                                "可能与人物 " + second.personId() + "（" + second.name() + "）重复");
                    }
                }
            }
        }
    }

    private String normalizePersonName(String name) {
        if (name == null) {
            return "";
        }
        return Normalizer.normalize(name, Normalizer.Form.NFKC)
                .strip()
                .replaceAll("\\s+", " ")
                .toLowerCase(Locale.ROOT);
    }

    private boolean isPlaceholderName(String normalizedName) {
        return normalizedName.startsWith("未命名") || normalizedName.startsWith("待命名");
    }

    private boolean areCompatibleGenders(String firstGender, String secondGender) {
        String first = normalizeGender(firstGender);
        String second = normalizeGender(secondGender);
        return first.equals(second) || "unknown".equals(first) || "unknown".equals(second);
    }

    private String normalizeGender(String gender) {
        if (gender == null || gender.isBlank()) {
            return "unknown";
        }
        return gender.strip().toLowerCase(Locale.ROOT);
    }

    private boolean areCompatibleBirthYears(Integer firstBirthYear, Integer secondBirthYear) {
        return firstBirthYear == null || secondBirthYear == null
                || Math.abs((long) firstBirthYear - secondBirthYear) <= 1;
    }

    private void checkDisconnectedPeople(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? "SELECT id, focus_family_id FROM publications WHERE id = ? "
                        + "AND focus_family_id IS NOT NULL AND focus_family_id <> ''"
                : "SELECT id, focus_family_id FROM publications "
                        + "WHERE focus_family_id IS NOT NULL AND focus_family_id <> ''";
        List<PublicationFocus> publications = new ArrayList<>();
        org.springframework.jdbc.core.RowCallbackHandler handler = rs -> {
            String familyId = rs.getString("focus_family_id");
            if (familyId != null && !familyId.isBlank()) {
                publications.add(new PublicationFocus(rs.getLong("id"), familyId));
            }
        };
        if (publicationId != null) {
            jdbc.query(sql, handler, publicationId);
        } else {
            jdbc.query(sql, handler);
        }

        for (PublicationFocus publication : publications) {
            checkDisconnectedPeopleInPublication(report, publication);
        }
    }

    private void checkDisconnectedPeopleInPublication(ConsistencyReport report, PublicationFocus publication) {
        Map<Long, PersonReference> peopleByDatabaseId = new LinkedHashMap<>();
        jdbc.query("SELECT id, person_id, name FROM persons WHERE publication_id = ? ORDER BY person_id", rs -> {
            long databaseId = rs.getLong("id");
            peopleByDatabaseId.put(databaseId,
                    new PersonReference(databaseId, rs.getString("person_id"), rs.getString("name")));
        }, publication.publicationId());

        Map<Long, FamilyTraversal> familiesByDatabaseId = new LinkedHashMap<>();
        Map<String, FamilyTraversal> familiesByFamilyId = new HashMap<>();
        jdbc.query("""
                SELECT f.id AS family_db_id, f.family_id, fm.person_db_id, fm.role
                FROM families f
                LEFT JOIN family_members fm ON fm.family_db_id = f.id
                WHERE f.publication_id = ?
                ORDER BY f.id, fm.id
                """, rs -> {
            long familyDatabaseId = rs.getLong("family_db_id");
            String familyId = rs.getString("family_id");
            FamilyTraversal family = familiesByDatabaseId.computeIfAbsent(familyDatabaseId,
                    ignored -> new FamilyTraversal(familyDatabaseId));
            familiesByFamilyId.putIfAbsent(familyId, family);

            Long personDatabaseId = rs.getObject("person_db_id", Long.class);
            if (personDatabaseId != null) {
                family.memberPersonIds.add(personDatabaseId);
                if ("adult".equalsIgnoreCase(rs.getString("role"))) {
                    family.adultPersonIds.add(personDatabaseId);
                }
            }
        }, publication.publicationId());

        FamilyTraversal focusFamily = familiesByFamilyId.get(publication.familyId());
        if (focusFamily == null) {
            return;
        }

        Map<Long, Set<Long>> familiesByAdult = new HashMap<>();
        for (FamilyTraversal family : familiesByDatabaseId.values()) {
            for (Long adultPersonId : family.adultPersonIds) {
                familiesByAdult.computeIfAbsent(adultPersonId, ignored -> new LinkedHashSet<>())
                        .add(family.databaseId);
            }
        }

        Set<Long> reachedPersonIds = new HashSet<>();
        Set<Long> visitedFamilyIds = new HashSet<>();
        ArrayDeque<Long> pendingFamilyIds = new ArrayDeque<>();
        pendingFamilyIds.add(focusFamily.databaseId);
        while (!pendingFamilyIds.isEmpty()) {
            long familyDatabaseId = pendingFamilyIds.removeFirst();
            if (!visitedFamilyIds.add(familyDatabaseId)) {
                continue;
            }
            FamilyTraversal family = familiesByDatabaseId.get(familyDatabaseId);
            reachedPersonIds.addAll(family.memberPersonIds);
            for (Long personId : family.memberPersonIds) {
                pendingFamilyIds.addAll(familiesByAdult.getOrDefault(personId, Set.of()));
            }
        }

        for (PersonReference person : peopleByDatabaseId.values()) {
            if (!reachedPersonIds.contains(person.databaseId())) {
                report.addIssue("disconnected_person", person.personId(), person.name(),
                        "该人物无法从焦点家族 " + publication.familyId() + " 沿家庭关系到达");
            }
        }
    }

    private void checkOrphanPersons(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? """
                    SELECT p.person_id, p.name FROM persons p
                    WHERE p.publication_id = ?
                    AND NOT EXISTS (
                        SELECT 1 FROM family_members fm WHERE fm.person_db_id = p.id
                    )
                    """
                : """
                    SELECT p.person_id, p.name FROM persons p
                    WHERE p.publication_id IS NOT NULL
                    AND NOT EXISTS (
                        SELECT 1 FROM family_members fm WHERE fm.person_db_id = p.id
                    )
                    """;
        if (publicationId != null) {
            jdbc.query(sql, rs -> {
                report.addIssue("orphan", rs.getString("person_id"),
                        rs.getString("name"), "该人物不属于任何家庭");
            }, publicationId);
        } else {
            jdbc.query(sql, rs -> {
                report.addIssue("orphan", rs.getString("person_id"),
                        rs.getString("name"), "该人物不属于任何家庭");
            });
        }
    }

    private void checkDateConflicts(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? "SELECT person_id, name, birth, death FROM persons WHERE publication_id = ? AND birth IS NOT NULL AND death IS NOT NULL"
                : "SELECT person_id, name, birth, death FROM persons WHERE birth IS NOT NULL AND death IS NOT NULL";
        org.springframework.jdbc.core.RowCallbackHandler handler = rs -> {
            String personId = rs.getString("person_id");
            String name = rs.getString("name");
            String birth = rs.getString("birth");
            String death = rs.getString("death");
            var by = DateTextParser.extractYear(birth);
            var dy = DateTextParser.extractYear(death);
            if (by.isPresent() && dy.isPresent() && by.get() > dy.get()) {
                report.addIssue("date_conflict", personId, name,
                    "出生年份(" + by.get() + ")晚于去世年份(" + dy.get() + ")");
            }
        };
        if (publicationId != null) {
            jdbc.query(sql, handler, publicationId);
        } else {
            jdbc.query(sql, handler);
        }
    }

    private void checkLifeStatusConflicts(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? "SELECT person_id, name, deceased, death FROM persons WHERE publication_id = ? AND deceased = false AND death IS NOT NULL AND death != ''"
                : "SELECT person_id, name, deceased, death FROM persons WHERE deceased = false AND death IS NOT NULL AND death != ''";
        org.springframework.jdbc.core.RowCallbackHandler handler = rs -> {
            report.addIssue("status_conflict", rs.getString("person_id"),
                rs.getString("name"), "标记为在世但有去世日期: " + rs.getString("death"));
        };
        if (publicationId != null) {
            jdbc.query(sql, handler, publicationId);
        } else {
            jdbc.query(sql, handler);
        }
    }

    private void checkEmptyFamilies(ConsistencyReport report, Long publicationId) {
        String sql = publicationId != null
                ? """
                    SELECT f.family_id FROM families f
                    WHERE f.publication_id = ?
                    AND NOT EXISTS (
                        SELECT 1 FROM family_members fm WHERE fm.family_db_id = f.id
                    )
                    """
                : """
                    SELECT f.family_id FROM families f
                    WHERE NOT EXISTS (
                        SELECT 1 FROM family_members fm WHERE fm.family_db_id = f.id
                    )
                    """;
        if (publicationId != null) {
            jdbc.query(sql, rs -> {
                report.addIssue("empty_family", "", "",
                        "空家族: " + rs.getString("family_id"));
            }, publicationId);
        } else {
            jdbc.query(sql, rs -> {
                report.addIssue("empty_family", "", "",
                        "空家族: " + rs.getString("family_id"));
            });
        }
    }
}
