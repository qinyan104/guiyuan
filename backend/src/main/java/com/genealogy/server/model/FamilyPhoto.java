package com.genealogy.server.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "family_photos")
public class FamilyPhoto {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "publication_id", nullable = false)
    private Long publicationId;

    @Column(name = "storage_key", nullable = false)
    private String storageKey;

    @Column(name = "mime_type", nullable = false, length = 64)
    private String mimeType;

    @Column(length = 160)
    private String title;

    @Column(name = "taken_year")
    private Integer takenYear;

    @Column(name = "taken_date", length = 64)
    private String takenDate;

    @Column(length = 160)
    private String location;

    @Column(columnDefinition = "TEXT")
    private String story;

    @Column(name = "uploaded_by", length = 100)
    private String uploadedBy;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getPublicationId() { return publicationId; }
    public void setPublicationId(Long publicationId) { this.publicationId = publicationId; }
    public String getStorageKey() { return storageKey; }
    public void setStorageKey(String storageKey) { this.storageKey = storageKey; }
    public String getMimeType() { return mimeType; }
    public void setMimeType(String mimeType) { this.mimeType = mimeType; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public Integer getTakenYear() { return takenYear; }
    public void setTakenYear(Integer takenYear) { this.takenYear = takenYear; }
    public String getTakenDate() { return takenDate; }
    public void setTakenDate(String takenDate) { this.takenDate = takenDate; }
    public String getLocation() { return location; }
    public void setLocation(String location) { this.location = location; }
    public String getStory() { return story; }
    public void setStory(String story) { this.story = story; }
    public String getUploadedBy() { return uploadedBy; }
    public void setUploadedBy(String uploadedBy) { this.uploadedBy = uploadedBy; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }
}
