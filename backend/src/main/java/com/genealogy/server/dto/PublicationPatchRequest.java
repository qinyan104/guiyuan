package com.genealogy.server.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 族谱增量更新请求。
 *
 * <p>与整份文档覆盖的 {@code PublicationSnapshot} 不同，本请求只携带发生变化的人员、
 * 家庭与被删除的实体 ID。服务端以「当前数据库状态 + 补丁」合并后执行校验，
 * 因此补齐了局部写入场景下的一致性保证：未出现在补丁中的实体保持原样，
 * 不会因为客户端快照陈旧而被删除。
 *
 * <p>{@code revision} 为乐观锁版本号，语义与整份保存一致。
 */
public class PublicationPatchRequest {

    @NotNull(message = "revision 不能为空")
    @Min(value = 0, message = "revision 必须是大于等于 0 的整数")
    private Long revision;

    @Size(max = 200, message = "标题不能超过 200 个字符")
    private String title;

    @Size(max = 200, message = "副标题不能超过 200 个字符")
    private String subtitle;

    @Size(max = 20, message = "焦点家庭 ID 不能超过 20 个字符")
    private String focusFamilyId;

    /** 族谱信息；为 null 表示不修改。 */
    private Map<String, Object> info;

    /** 版式设置；为 null 表示不修改。 */
    private Map<String, Object> settings;

    /** 需要写入（新增或更新）的人员，按 personId 索引。 */
    private Map<String, Object> people;

    /** 需要写入（新增或更新）的家庭，按 familyId 索引。 */
    private Map<String, Object> families;

    private List<String> deletedPersonIds;

    private List<String> deletedFamilyIds;

    public Long getRevision() {
        return revision;
    }

    public void setRevision(Long revision) {
        this.revision = revision;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSubtitle() {
        return subtitle;
    }

    public void setSubtitle(String subtitle) {
        this.subtitle = subtitle;
    }

    public String getFocusFamilyId() {
        return focusFamilyId;
    }

    public void setFocusFamilyId(String focusFamilyId) {
        this.focusFamilyId = focusFamilyId;
    }

    public Map<String, Object> getInfo() {
        return info;
    }

    public void setInfo(Map<String, Object> info) {
        this.info = info;
    }

    public Map<String, Object> getSettings() {
        return settings;
    }

    public void setSettings(Map<String, Object> settings) {
        this.settings = settings;
    }

    public Map<String, Object> getPeople() {
        return people != null ? people : Map.of();
    }

    public void setPeople(Map<String, Object> people) {
        this.people = people;
    }

    public Map<String, Object> getFamilies() {
        return families != null ? families : Map.of();
    }

    public void setFamilies(Map<String, Object> families) {
        this.families = families;
    }

    public List<String> getDeletedPersonIds() {
        return deletedPersonIds != null ? deletedPersonIds : List.of();
    }

    public void setDeletedPersonIds(List<String> deletedPersonIds) {
        this.deletedPersonIds = deletedPersonIds;
    }

    public List<String> getDeletedFamilyIds() {
        return deletedFamilyIds != null ? deletedFamilyIds : List.of();
    }

    public void setDeletedFamilyIds(List<String> deletedFamilyIds) {
        this.deletedFamilyIds = deletedFamilyIds;
    }

    /** 补丁是否完全没有实体改动（仅元数据或空补丁）。 */
    public boolean hasNoEntityChanges() {
        return getPeople().isEmpty() && getFamilies().isEmpty()
                && getDeletedPersonIds().isEmpty() && getDeletedFamilyIds().isEmpty();
    }

    /** 供 {@link com.genealogy.server.service.PhotoService} 校验头像可读性使用的伪文档结构。 */
    public Map<String, Object> toAvatarCheckPayload() {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("people", getPeople());
        return payload;
    }

    /** 合并用的空补丁构造（测试与内部调用便利）。 */
    public static PublicationPatchRequest empty(Long revision) {
        PublicationPatchRequest request = new PublicationPatchRequest();
        request.setRevision(revision);
        request.setPeople(new LinkedHashMap<>());
        request.setFamilies(new LinkedHashMap<>());
        request.setDeletedPersonIds(new ArrayList<>());
        request.setDeletedFamilyIds(new ArrayList<>());
        return request;
    }
}
