package com.genealogy.server.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "branch_sync_requests")
public class BranchSyncRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "master_publication_id", nullable = false)
    private Long masterPublicationId;

    @Column(name = "mount_person_id", nullable = false, length = 64)
    private String mountPersonId;

    @Column(name = "branch_publication_id", nullable = false)
    private Long branchPublicationId;

    @Column(name = "submitted_by_user_id", nullable = false)
    private Long submittedByUserId;

    @Column(name = "target_revision", nullable = false)
    private Long targetRevision;

    @Column(name = "accepted_revision")
    private Long acceptedRevision;

    @Column(length = 500)
    private String summary;

    @Column(nullable = false, length = 20)
    private String status = "PENDING"; // PENDING, ACCEPTED, REJECTED

    @Column(name = "reviewed_by_user_id")
    private Long reviewedByUserId;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    protected void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    protected void onUpdate() {
        updatedAt = LocalDateTime.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getMasterPublicationId() { return masterPublicationId; }
    public void setMasterPublicationId(Long masterPublicationId) { this.masterPublicationId = masterPublicationId; }
    public String getMountPersonId() { return mountPersonId; }
    public void setMountPersonId(String mountPersonId) { this.mountPersonId = mountPersonId; }
    public Long getBranchPublicationId() { return branchPublicationId; }
    public void setBranchPublicationId(Long branchPublicationId) { this.branchPublicationId = branchPublicationId; }
    public Long getSubmittedByUserId() { return submittedByUserId; }
    public void setSubmittedByUserId(Long submittedByUserId) { this.submittedByUserId = submittedByUserId; }
    public Long getTargetRevision() { return targetRevision; }
    public void setTargetRevision(Long targetRevision) { this.targetRevision = targetRevision; }
    public Long getAcceptedRevision() { return acceptedRevision; }
    public void setAcceptedRevision(Long acceptedRevision) { this.acceptedRevision = acceptedRevision; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Long getReviewedByUserId() { return reviewedByUserId; }
    public void setReviewedByUserId(Long reviewedByUserId) { this.reviewedByUserId = reviewedByUserId; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }
}
