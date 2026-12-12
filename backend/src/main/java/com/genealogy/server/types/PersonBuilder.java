package com.genealogy.server.types;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Typed construction and legacy JSON coercion stay at the payload boundary. */
public final class PersonBuilder {
    private String id;
    private String name = "Unknown";
    private String gender = "unknown";
    private String birth;
    private String death;
    private Integer birthYear;
    private Integer deathYear;
    private String birthCalendar;
    private String deathCalendar;
    private Boolean deceased;
    private String age;
    private String titleName;
    private String clan;
    private String note;
    private String highlightRole;
    private Boolean isMountPoint;
    private Long targetPublicationId;
    private Long targetRootPersonId;
    private String primaryParentFamilyId;
    private Long dbId;
    private String avatarUrl;
    private MountPointTarget mountPointTarget;
    private Long photoId;
    private String photoBase64;
    private Long rowVersion;
    private final Set<String> fields = new HashSet<>();
    private final Set<String> nullFields = new HashSet<>();
    private final List<PersonInput.Violation> violations = new ArrayList<>();

    public PersonBuilder() {}

    public PersonBuilder(Person person) {
        id = person.id();
        name = person.name();
        gender = person.gender();
        birth = person.birth();
        death = person.death();
        birthYear = person.birthYear();
        deathYear = person.deathYear();
        birthCalendar = person.birthCalendar();
        deathCalendar = person.deathCalendar();
        deceased = person.deceased();
        age = person.age();
        titleName = person.titleName();
        clan = person.clan();
        note = person.note();
        highlightRole = person.highlightRole();
        isMountPoint = person.isMountPoint();
        targetPublicationId = person.targetPublicationId();
        targetRootPersonId = person.targetRootPersonId();
        primaryParentFamilyId = person.primaryParentFamilyId();
        dbId = person.dbId();
        avatarUrl = person.avatarUrl();
        mountPointTarget = person.mountPointTarget();
        photoId = person.photoId();
        photoBase64 = person.photoBase64();
        rowVersion = person.rowVersion();
        fields.addAll(person.input().fields());
        nullFields.addAll(person.input().nullFields());
        violations.addAll(person.input().violations());
    }

    public PersonBuilder id(String value) { id = value; track("id", value == null); return this; }
    public PersonBuilder name(String value) { name = value; track("name", value == null); return this; }
    public PersonBuilder gender(String value) { gender = value; track("gender", value == null); return this; }
    public PersonBuilder birth(String value) { birth = value; track("birth", value == null); return this; }
    public PersonBuilder death(String value) { death = value; track("death", value == null); return this; }
    public PersonBuilder birthYear(Integer value) { birthYear = value; track("birthYear", value == null); return this; }
    public PersonBuilder deathYear(Integer value) { deathYear = value; track("deathYear", value == null); return this; }
    public PersonBuilder birthCalendar(String value) { birthCalendar = value; track("birthCalendar", value == null); return this; }
    public PersonBuilder deathCalendar(String value) { deathCalendar = value; track("deathCalendar", value == null); return this; }
    public PersonBuilder deceased(Boolean value) { deceased = value; track("deceased", value == null); return this; }
    public PersonBuilder age(String value) { age = value; track("age", value == null); return this; }
    public PersonBuilder titleName(String value) { titleName = value; track("titleName", value == null); return this; }
    public PersonBuilder clan(String value) { clan = value; track("clan", value == null); return this; }
    public PersonBuilder note(String value) { note = value; track("note", value == null); return this; }
    public PersonBuilder highlightRole(String value) { highlightRole = value; track("highlightRole", value == null); return this; }
    public PersonBuilder isMountPoint(Boolean value) { isMountPoint = value; track("isMountPoint", value == null); return this; }
    public PersonBuilder targetPublicationId(Long value) { targetPublicationId = value; track("targetPublicationId", value == null); return this; }
    public PersonBuilder targetRootPersonId(Long value) { targetRootPersonId = value; track("targetRootPersonId", value == null); return this; }
    public PersonBuilder primaryParentFamilyId(String value) { primaryParentFamilyId = value; track("primaryParentFamilyId", value == null); return this; }
    public PersonBuilder dbId(Long value) { dbId = value; track("dbId", value == null); return this; }
    public PersonBuilder avatarUrl(String value) { avatarUrl = value; track("avatarUrl", value == null); return this; }
    public PersonBuilder mountPointTarget(MountPointTarget value) { mountPointTarget = value; track("mountPointTarget", value == null); return this; }
    public PersonBuilder photoId(Long value) { photoId = value; track("photoId", value == null); return this; }
    public PersonBuilder photoBase64(String value) { photoBase64 = value; track("photoBase64", value == null); return this; }
    /** 行级版本号是服务端元数据，不进入可编辑字段集合。 */
    public PersonBuilder rowVersion(Long value) { rowVersion = value; return this; }

    /** Privacy projection historically adds explicit nulls, including legacy photo keys. */
    public PersonBuilder nullField(String field) { track(field, true); return this; }

    private void track(String field, boolean isNull) {
        fields.add(field);
        if (isNull) nullFields.add(field); else nullFields.remove(field);
    }

    public Person build() {
        return new Person(id, name, gender, birth, death, birthYear, deathYear, birthCalendar, deathCalendar, deceased, age, titleName, clan, note, highlightRole, isMountPoint, targetPublicationId, targetRootPersonId, primaryParentFamilyId, dbId, avatarUrl, mountPointTarget, photoId, photoBase64,
                new PersonInput(fields, nullFields, violations), rowVersion);
    }

    public static PersonBuilder fromJson(JsonNode node) {
        PersonBuilder result = new PersonBuilder();
        if (node == null || !node.isObject()) return result;
        if (node.has("id")) result.id(text(node.get("id")));
        if (node.has("name")) result.name(text(node.get("name")));
        if (node.has("gender")) result.gender(text(node.get("gender")));
        if (node.has("birth")) result.birth(text(node.get("birth")));
        if (node.has("death")) result.death(text(node.get("death")));
        if (node.has("birthCalendar")) result.birthCalendar(text(node.get("birthCalendar")));
        if (node.has("deathCalendar")) result.deathCalendar(text(node.get("deathCalendar")));
        if (node.has("age")) result.age(text(node.get("age")));
        if (node.has("titleName")) result.titleName(text(node.get("titleName")));
        if (node.has("clan")) result.clan(text(node.get("clan")));
        if (node.has("note")) result.note(text(node.get("note")));
        if (node.has("highlightRole")) result.highlightRole(text(node.get("highlightRole")));
        if (node.has("primaryParentFamilyId")) result.primaryParentFamilyId(text(node.get("primaryParentFamilyId")));
        if (node.has("avatarUrl")) result.avatarUrl(text(node.get("avatarUrl")));
        if (node.has("photoBase64")) result.photoBase64(text(node.get("photoBase64")));
        if (node.has("targetPublicationId")) result.targetPublicationId(PayloadJson.longValue(node.get("targetPublicationId")));
        if (node.has("targetRootPersonId")) result.targetRootPersonId(PayloadJson.longValue(node.get("targetRootPersonId")));
        if (node.has("dbId")) result.dbId(PayloadJson.longValue(node.get("dbId")));
        if (node.has("photoId")) result.photoId(PayloadJson.longValue(node.get("photoId")));
        if (node.has("birthYear")) result.birthYear(result.year(node.get("birthYear"), "birthYear"));
        if (node.has("deathYear")) result.deathYear(result.year(node.get("deathYear"), "deathYear"));
        if (node.has("deceased")) {
            JsonNode value = node.get("deceased");
            if (!value.isNull() && !value.isBoolean()) {
                result.violations.add(new PersonInput.Violation("deceased", "deceased 必须是布尔值"));
            }
            result.deceased(value.isBoolean() ? value.booleanValue() : null);
        }
        if (node.has("isMountPoint")) result.isMountPoint(node.get("isMountPoint").isBoolean()
                ? node.get("isMountPoint").booleanValue() : null);
        if (node.has("mountPointTarget")) result.mountPointTarget(MountPointTarget.fromJson(node.get("mountPointTarget")));
        return result;
    }

    private Integer year(JsonNode value, String field) {
        if (value == null || value.isNull()) return null;
        if (value.isNumber()) {
            double number = value.doubleValue();
            if (!Double.isFinite(number) || number < -9999 || number > 99999) {
                violations.add(new PersonInput.Violation(field, "年份数值超出有效范围"));
            }
            return value.intValue();
        }
        if (value.isTextual() && !value.textValue().isBlank()) {
            try { return Integer.parseInt(value.textValue().trim()); }
            catch (NumberFormatException ignored) {
                violations.add(new PersonInput.Violation(field, "年份格式无效: " + value.textValue()));
            }
        }
        return null;
    }

    private static String text(JsonNode value) {
        return value == null || value.isNull() ? null : value.asText();
    }

    public static final class Deserializer extends JsonDeserializer<Person> {
        @Override
        public Person deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            JsonNode node = parser.getCodec().readTree(parser);
            return node.isObject() ? fromJson(node).build() : null;
        }
    }
}
