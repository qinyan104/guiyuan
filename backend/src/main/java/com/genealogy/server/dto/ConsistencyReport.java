package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.ArrayList;
import java.util.List;

public class ConsistencyReport {

    public static class Issue {
        public String type;
        public String personId;
        public String personName;
        public String detail;
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public String relatedPersonId;
        @JsonInclude(JsonInclude.Include.NON_NULL)
        public String relatedPersonName;

        public Issue(String type, String personId, String personName, String detail) {
            this(type, personId, personName, detail, null, null);
        }

        public Issue(String type, String personId, String personName, String detail,
                     String relatedPersonId, String relatedPersonName) {
            this.type = type;
            this.personId = personId;
            this.personName = personName;
            this.detail = detail;
            this.relatedPersonId = relatedPersonId;
            this.relatedPersonName = relatedPersonName;
        }
    }

    private int totalIssues;
    private List<Issue> issues = new ArrayList<>();

    public int getTotalIssues() { return totalIssues; }
    public void setTotalIssues(int totalIssues) { this.totalIssues = totalIssues; }
    public List<Issue> getIssues() { return issues; }
    public void setIssues(List<Issue> issues) { this.issues = issues; }

    public void addIssue(String type, String personId, String personName, String detail) {
        issues.add(new Issue(type, personId, personName, detail));
    }

    public void addRelatedPersonIssue(String type, String personId, String personName,
                                      String relatedPersonId, String relatedPersonName, String detail) {
        issues.add(new Issue(type, personId, personName, detail, relatedPersonId, relatedPersonName));
    }
}
