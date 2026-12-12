package com.genealogy.server.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "persons", uniqueConstraints = @UniqueConstraint(columnNames = {"publication_id", "person_id"}))
public class Person {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "publication_id", nullable = false)
    private Long publicationId;

    @Column(name = "person_id", nullable = false, length = 20)
    private String personId;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false, length = 10)
    private String gender = "unknown";

    @Column(length = 50)
    private String birth;

    @Column(length = 50)
    private String death;

    @Column(name = "birth_year")
    private Integer birthYear;

    @Column(name = "death_year")
    private Integer deathYear;

    @Column(name = "birth_calendar", length = 16)
    private String birthCalendar;

    @Column(name = "death_calendar", length = 16)
    private String deathCalendar;

    @Column
    private Boolean deceased = false;

    @Column(length = 20)
    private String age;

    @Column(name = "title_name", length = 100)
    private String titleName;

    @Column(length = 100)
    private String clan;

    @Column(columnDefinition = "TEXT")
    private String note;

    @Column(name = "highlight_role", length = 20)
    private String highlightRole;

    @Column(name = "photo_id")
    private Long photoId;

    @Column(name = "is_mount_point", nullable = false)
    private Boolean isMountPoint = false;

    @Column(name = "target_publication_id")
    private Long targetPublicationId;

    @Column(name = "target_root_person_id")
    private Long targetRootPersonId;

    @Column(name = "primary_parent_family_id", length = 64)
    private String primaryParentFamilyId;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    /** 行级乐观锁版本号：单人编辑以它做 CAS 判定，避免整谱 revision 的误冲突。 */
    @Column(name = "row_version", nullable = false)
    private Long rowVersion = 0L;

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
        if (rowVersion == null) rowVersion = 0L;
    }

    /** 任何经由 ORM 的人物行更新都会推进自身版本号，与写入通道无关。 */
    @PreUpdate
    protected void onUpdate() {
        rowVersion = (rowVersion == null ? 0L : rowVersion) + 1;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public Long getPublicationId() { return publicationId; }
    public void setPublicationId(Long publicationId) { this.publicationId = publicationId; }
    public String getPersonId() { return personId; }
    public void setPersonId(String personId) { this.personId = personId; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getGender() { return gender; }
    public void setGender(String gender) { this.gender = gender; }
    public String getBirth() { return birth; }
    public void setBirth(String birth) { this.birth = birth; }
    public String getDeath() { return death; }
    public void setDeath(String death) { this.death = death; }
    public Integer getBirthYear() { return birthYear; }
    public void setBirthYear(Integer birthYear) { this.birthYear = birthYear; }
    public Integer getDeathYear() { return deathYear; }
    public void setDeathYear(Integer deathYear) { this.deathYear = deathYear; }
    public String getBirthCalendar() { return birthCalendar; }
    public void setBirthCalendar(String birthCalendar) { this.birthCalendar = birthCalendar; }
    public String getDeathCalendar() { return deathCalendar; }
    public void setDeathCalendar(String deathCalendar) { this.deathCalendar = deathCalendar; }
    public Boolean getDeceased() { return deceased; }
    public void setDeceased(Boolean deceased) { this.deceased = deceased; }
    public String getAge() { return age; }
    public void setAge(String age) { this.age = age; }
    public String getTitleName() { return titleName; }
    public void setTitleName(String titleName) { this.titleName = titleName; }
    public String getClan() { return clan; }
    public void setClan(String clan) { this.clan = clan; }
    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }
    public String getHighlightRole() { return highlightRole; }
    public void setHighlightRole(String highlightRole) { this.highlightRole = highlightRole; }
    public Long getPhotoId() { return photoId; }
    public void setPhotoId(Long photoId) { this.photoId = photoId; }

    public Boolean getIsMountPoint() { return isMountPoint; }
    public void setIsMountPoint(Boolean isMountPoint) { this.isMountPoint = isMountPoint; }

    public Long getTargetPublicationId() { return targetPublicationId; }
    public void setTargetPublicationId(Long targetPublicationId) { this.targetPublicationId = targetPublicationId; }

    public Long getTargetRootPersonId() { return targetRootPersonId; }
    public void setTargetRootPersonId(Long targetRootPersonId) { this.targetRootPersonId = targetRootPersonId; }

    public String getPrimaryParentFamilyId() { return primaryParentFamilyId; }
    public void setPrimaryParentFamilyId(String primaryParentFamilyId) { this.primaryParentFamilyId = primaryParentFamilyId; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public Long getRowVersion() { return rowVersion; }
    public void setRowVersion(Long rowVersion) { this.rowVersion = rowVersion; }
}
