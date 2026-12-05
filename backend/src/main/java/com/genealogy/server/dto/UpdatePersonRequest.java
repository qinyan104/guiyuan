package com.genealogy.server.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/**
 * 单个人物局部更新强类型 DTO，在 HTTP 反序列化边界拦截非法字段类型与越界值。
 */
public class UpdatePersonRequest {

    @JsonIgnore
    private final Set<String> presentFields = new HashSet<>();

    private Long expectedRevision;
    private Long revision;

    @Size(max = 100, message = "姓名不能超过 100 个字符")
    private String name;

    @Pattern(regexp = "^(male|female|unknown)?$", message = "性别必须是 male、female 或 unknown")
    private String gender;

    @Size(max = 64, message = "出生日期不能超过 64 个字符")
    private String birth;

    @Size(max = 64, message = "去世日期不能超过 64 个字符")
    private String death;

    private Integer birthYear;
    private Integer deathYear;

    @Pattern(regexp = "^(solar|lunar|unknown)?$", message = "出生历法必须是 solar、lunar 或 unknown")
    private String birthCalendar;

    @Pattern(regexp = "^(solar|lunar|unknown)?$", message = "去世历法必须是 solar、lunar 或 unknown")
    private String deathCalendar;

    private Boolean deceased;

    @Size(max = 32, message = "年龄不能超过 32 个字符")
    private String age;

    @Size(max = 100, message = "字/号不能超过 100 个字符")
    private String titleName;

    @Size(max = 100, message = "氏族不能超过 100 个字符")
    private String clan;

    @Size(max = 2000, message = "备注不能超过 2000 个字符")
    private String note;

    @Size(max = 100, message = "高亮角色不能超过 100 个字符")
    private String highlightRole;

    @Size(max = 2000000, message = "头像数据过大")
    private String avatarUrl;

    private Boolean isMountPoint;
    private Long targetPublicationId;
    private Long targetRootPersonId;
    private Map<String, Object> mountPointTarget;

    public Long getExpectedRevision() { return expectedRevision; }
    public void setExpectedRevision(Long expectedRevision) { this.expectedRevision = expectedRevision; }
    public Long getRevision() { return revision; }
    public void setRevision(Long revision) { this.revision = revision; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; presentFields.add("name"); }

    public String getGender() { return gender; }
    public void setGender(String gender) { this.gender = gender; presentFields.add("gender"); }

    public String getBirth() { return birth; }
    public void setBirth(String birth) { this.birth = birth; presentFields.add("birth"); }

    public String getDeath() { return death; }
    public void setDeath(String death) { this.death = death; presentFields.add("death"); }

    public Integer getBirthYear() { return birthYear; }
    public void setBirthYear(Integer birthYear) { this.birthYear = birthYear; presentFields.add("birthYear"); }

    public Integer getDeathYear() { return deathYear; }
    public void setDeathYear(Integer deathYear) { this.deathYear = deathYear; presentFields.add("deathYear"); }

    public String getBirthCalendar() { return birthCalendar; }
    public void setBirthCalendar(String birthCalendar) { this.birthCalendar = birthCalendar; presentFields.add("birthCalendar"); }

    public String getDeathCalendar() { return deathCalendar; }
    public void setDeathCalendar(String deathCalendar) { this.deathCalendar = deathCalendar; presentFields.add("deathCalendar"); }

    public Boolean getDeceased() { return deceased; }
    public void setDeceased(Boolean deceased) { this.deceased = deceased; presentFields.add("deceased"); }

    public String getAge() { return age; }
    public void setAge(String age) { this.age = age; presentFields.add("age"); }

    public String getTitleName() { return titleName; }
    public void setTitleName(String titleName) { this.titleName = titleName; presentFields.add("titleName"); }

    public String getClan() { return clan; }
    public void setClan(String clan) { this.clan = clan; presentFields.add("clan"); }

    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; presentFields.add("note"); }

    public String getHighlightRole() { return highlightRole; }
    public void setHighlightRole(String highlightRole) { this.highlightRole = highlightRole; presentFields.add("highlightRole"); }

    public String getAvatarUrl() { return avatarUrl; }
    public void setAvatarUrl(String avatarUrl) { this.avatarUrl = avatarUrl; presentFields.add("avatarUrl"); }

    public Boolean getIsMountPoint() { return isMountPoint; }
    public void setIsMountPoint(Boolean isMountPoint) { this.isMountPoint = isMountPoint; presentFields.add("isMountPoint"); }

    public Long getTargetPublicationId() { return targetPublicationId; }
    public void setTargetPublicationId(Long targetPublicationId) { this.targetPublicationId = targetPublicationId; presentFields.add("targetPublicationId"); }

    public Long getTargetRootPersonId() { return targetRootPersonId; }
    public void setTargetRootPersonId(Long targetRootPersonId) { this.targetRootPersonId = targetRootPersonId; presentFields.add("targetRootPersonId"); }

    public Map<String, Object> getMountPointTarget() { return mountPointTarget; }
    public void setMountPointTarget(Map<String, Object> mountPointTarget) { this.mountPointTarget = mountPointTarget; presentFields.add("mountPointTarget"); }

    public Map<String, Object> toPatchMap() {
        Map<String, Object> map = new LinkedHashMap<>();
        if (presentFields.contains("name")) map.put("name", name);
        if (presentFields.contains("gender")) map.put("gender", gender);
        if (presentFields.contains("birth")) map.put("birth", birth);
        if (presentFields.contains("death")) map.put("death", death);
        if (presentFields.contains("birthYear")) map.put("birthYear", birthYear);
        if (presentFields.contains("deathYear")) map.put("deathYear", deathYear);
        if (presentFields.contains("birthCalendar")) map.put("birthCalendar", birthCalendar);
        if (presentFields.contains("deathCalendar")) map.put("deathCalendar", deathCalendar);
        if (presentFields.contains("deceased")) map.put("deceased", deceased);
        if (presentFields.contains("age")) map.put("age", age);
        if (presentFields.contains("titleName")) map.put("titleName", titleName);
        if (presentFields.contains("clan")) map.put("clan", clan);
        if (presentFields.contains("note")) map.put("note", note);
        if (presentFields.contains("highlightRole")) map.put("highlightRole", highlightRole);
        if (presentFields.contains("avatarUrl")) map.put("avatarUrl", avatarUrl);
        if (presentFields.contains("isMountPoint")) map.put("isMountPoint", isMountPoint);
        if (presentFields.contains("targetPublicationId")) map.put("targetPublicationId", targetPublicationId);
        if (presentFields.contains("targetRootPersonId")) map.put("targetRootPersonId", targetRootPersonId);
        if (presentFields.contains("mountPointTarget")) map.put("mountPointTarget", mountPointTarget);
        return map;
    }
}
