package com.genealogy.server.service;

import com.genealogy.server.dto.ConsistencyReport;
import com.genealogy.server.util.DateTextParser;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ConsistencyService {

    private final JdbcTemplate jdbc;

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

        report.setTotalIssues(report.getIssues().size());
        return report;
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
