package com.genealogy.server.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PersonBuilder;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.PublicationInfo;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.genealogy.server.auth.ShareSubject;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class PublicationViewProjector {

    private static final Pattern PHOTO_URL_PATTERN = Pattern.compile("/api/photos/(\\d+)");
    
    /**
     * 默认脱敏配置。这里只保留 {@code projectRedacted} 真正会读取的键。
     *
     * <p>历史上还声明过 {@code hideContactInfo} 与 {@code maxExportDepth}，但二者从未被
     * 任何代码消费（人物模型也没有联系方式字段），留着会让调用方误以为这两项已受控，
     * 因此移除。若将来要做，必须先在这里实现规则再恢复配置键。
     *
     * <p>photo 默认 LIVING：旧版分享链接/授权（只有 hideLivingSensitive 或干脆没有
     * profile 键）曾经因为 photo 默认 NONE 而在世者照片照旧可下载，现在必须默认收紧。
     *
     * <p>{@code infoText} 控制 {@code publication.info} 里的自由文本（description、
     * revisionNotes、familyMotto、ancestralOrigin、hallName 以及未知的历史扩展键）。
     * 这些字段是谱书正文/修订说明，作者很容易在里面写进在世者的姓名、住址、近况，
     * 而它们没有人物那样的 {@code deceased} 标记可供判断，无法做逐字段的在世判定，
     * 因此这里只提供「整段保留」与「整段剥离」两种取值：公开分享默认剥离（ALL），
     * 只读协作者默认保留（NONE），协作侧行为保持不变。
     */
    private record RedactionProfile(String dates, String note, String photo, String name,
                                    String gender, String clan, String titleName, boolean photoProxy,
                                    String infoText) {}

    static final RedactionProfile DEFAULT_REDACTION_PROFILE = new RedactionProfile(
            "LIVING", "LIVING", "LIVING", "MASK", "LIVING", "LIVING", "LIVING", true, "NONE");

    /** 公开分享链接默认比只读协作者更保守：在世者姓名打码，性别/宗族/字辈隐藏，info 自由文本剥离。 */
    static final RedactionProfile DEFAULT_SHARE_REDACTION_PROFILE = new RedactionProfile(
            "LIVING", "LIVING", "LIVING", "MASK", "LIVING", "LIVING", "LIVING", true, "ALL");

    private final ObjectMapper objectMapper;

    public PublicationViewProjector(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /**
     * Entry point for Share links.
     */
    public PublicationDetailResponse projectRedacted(PublicationDetailResponse fullData, ShareSubject subject, String token) {
        return projectRedacted(fullData, subject.getRedactionProfileJson(), token, DEFAULT_SHARE_REDACTION_PROFILE);
    }

    public PublicationDetailResponse projectRedacted(PublicationDetailResponse fullData, String profileJson, String token) {
        return projectRedacted(fullData, profileJson, token, DEFAULT_REDACTION_PROFILE);
    }

    private PublicationDetailResponse projectRedacted(PublicationDetailResponse fullData, String profileJson,
                                                      String token, RedactionProfile fallback) {
        RedactionProfile profile = parseProfile(profileJson, fallback);
        PublicationData document = redactInfoFreeText(fullData.publication(), profile);
        Map<String, Person> people = document.people();
        if (people == null) return fullData.withPublication(document);
        Map<String, Person> redactedPeople = new LinkedHashMap<>();
        for (Map.Entry<String, Person> entry : people.entrySet()) {
            Person person = redactLivingSensitive(entry.getValue(), profile);
            if (token != null && profile.photoProxy()) person = proxyPhotoUrl(person, token);
            redactedPeople.put(entry.getKey(), person);
        }
        return fullData.withPublication(document.withEntities(redactedPeople, document.families()));
    }

    /**
     * 剥离族谱简介里的自由文本。
     *
     * <p>人物脱敏依赖 {@code deceased} 标记，而 {@code info} 里的 description / revisionNotes /
     * familyMotto 等是一整段自然语言，没有可信的在世标记可以逐字段判定，任何「按在世者过滤」
     * 的尝试都只能靠正则猜名字，既漏又误伤。因此公开分享默认整段剥离：把这些字段置空
     * （序列化后这些键不再出现在响应里），未知的历史扩展键也一并丢弃——它们同样是不受控
     * 的自由 JSON，可能承载同样的文字。只读协作者（{@code DEFAULT_REDACTION_PROFILE}）的
     * infoText 为 NONE，走不到这里，协作视图保持原样。
     */
    private PublicationData redactInfoFreeText(PublicationData document, RedactionProfile profile) {
        // 与审计摘要同理：这里没有「已故」这一可信信号，LIVING/ALL 一律按敏感处理。
        if (!shouldRedact(profile.infoText(), false)) return document;
        PublicationInfo info = document.info();
        // null 与显式 JSON null 本来就不含任何文字，保留原样以免改动存储语义。
        if (info == null || info == PublicationInfo.jsonNull()) return document;
        return document.withInfo(new PublicationInfo(null, null, null, null, null, Map.of()));
    }

    private String getRule(JsonNode profile, String key, String legacyKey, String defaultValue) {
        JsonNode value = profile.get(key);
        if (value != null && value.isTextual()) return value.textValue();
        JsonNode legacyValue = legacyKey == null ? null : profile.get(legacyKey);
        if (legacyValue != null && legacyValue.isBoolean()) return legacyValue.booleanValue() ? "LIVING" : "NONE";
        return defaultValue;
    }

    public Person projectPerson(Person input, String profileJson) {
        RedactionProfile profile = parseProfile(profileJson);
        return redactLivingSensitive(input, profile);
    }

    public String projectHistoryDetail(String detail, String profileJson) {
        RedactionProfile profile = parseProfile(profileJson);
        try {
            JsonNode entries = objectMapper.readTree(detail == null ? "" : detail);
            if (entries == null || !entries.isArray()) return "族谱资料变更（详情已隐藏）";
            for (JsonNode entry : entries) {
                if (!(entry instanceof ObjectNode entryObject) || !entry.path("changes").isArray()) {
                    return "族谱资料变更（详情已隐藏）";
                }
                if (shouldRedact(profile.name(), false)) {
                    entryObject.put("personName", "已隐藏");
                } else if ("MASK".equals(profile.name())) {
                    entryObject.put("personName", maskName(entry.path("personName").asText(null)));
                }
                for (JsonNode change : entry.path("changes")) {
                    if (!(change instanceof ObjectNode object)) return "族谱资料变更（详情已隐藏）";
                    String field = change.path("field").asText();
                    String rule = switch (field) {
                        case "birth", "death", "birthYear", "deathYear", "birthCalendar", "deathCalendar", "age", "deceased" ->
                                profile.dates();
                        case "note" -> profile.note();
                        case "avatarUrl", "photoId", "photoBase64" -> profile.photo();
                        case "name" -> profile.name();
                        case "gender" -> profile.gender();
                        case "clan" -> profile.clan();
                        case "titleName" -> profile.titleName();
                        default -> "NONE";
                    };
                    // 审计摘要没有可信的历史生存状态；LIVING/MASK 对旧值与新值均按敏感处理。
                    if (shouldRedact(rule, false) || ("MASK".equals(rule) && "name".equals(field))) {
                        object.put("old", "已隐藏");
                        object.put("new", "已隐藏");
                    }
                }
            }
            return objectMapper.writeValueAsString(entries);
        } catch (JsonProcessingException e) {
            return "族谱资料变更（详情已隐藏）";
        }
    }

    private Person redactLivingSensitive(Person person, RedactionProfile profile) {
        boolean isDeceased = Boolean.TRUE.equals(person.deceased());
        PersonBuilder result = person.toBuilder();
        if (shouldRedact(profile.dates(), isDeceased)) {
            result.birth(null).death(null).birthYear(null).deathYear(null)
                    .birthCalendar(null).deathCalendar(null).age(null);
        }
        if (shouldRedact(profile.note(), isDeceased)) result.note(null);
        if (shouldRedact(profile.photo(), isDeceased)) result.photoId(null).avatarUrl(null).photoBase64(null);
        if (shouldRedact(profile.gender(), isDeceased)) result.gender(null);
        if (shouldRedact(profile.clan(), isDeceased)) result.clan(null);
        if (shouldRedact(profile.titleName(), isDeceased)) result.titleName(null);
        if (shouldRedact(profile.name(), isDeceased)) {
            result.name("已隐藏");
        } else if ("MASK".equals(profile.name()) && !isDeceased) {
            result.name(maskName(person.name()));
        }
        return result.build();
    }

    private String maskName(String name) {
        if (name == null || name.isBlank()) return "***";
        int[] codePoints = name.codePoints().toArray();
        if (codePoints.length <= 1) return "*";
        StringBuilder masked = new StringBuilder();
        masked.appendCodePoint(codePoints[0]);
        for (int i = 1; i < codePoints.length; i++) masked.append('*');
        return masked.toString();
    }

    public boolean canExposePhoto(String profileJson, Boolean deceased) {
        RedactionProfile profile = parseProfile(profileJson);
        return !shouldRedact(profile.photo(), Boolean.TRUE.equals(deceased));
    }

    public String projectName(String name, String profileJson) {
        RedactionProfile profile = parseProfile(profileJson);
        if (shouldRedact(profile.name(), false)) return "已隐藏";
        if ("MASK".equals(profile.name())) return maskName(name);
        return name;
    }

    /** 判断指定人物的姓名在当前脱敏策略下是否被隐藏或打码。 */
    public boolean isNameRedacted(String profileJson, Boolean deceased) {
        RedactionProfile profile = parseProfile(profileJson);
        boolean isDeceased = Boolean.TRUE.equals(deceased);
        return shouldRedact(profile.name(), isDeceased)
                || ("MASK".equals(profile.name()) && !isDeceased);
    }

    /**
     * 该校验消息/审计摘要是否必须对只读成员隐藏：和人物脱敏使用同一份配置，
     * 只要 dates 或 note 对在世者生效，自然语言消息里的生卒年、亲属姓名就会泄露。
     */
    public boolean hidesLivingDetails(String profileJson) {
        RedactionProfile profile = parseProfile(profileJson);
        return !"NONE".equals(profile.dates())
                || !"NONE".equals(profile.note())
                || !"NONE".equals(profile.name())
                || !"NONE".equals(profile.gender());
    }

    private boolean shouldRedact(String rule, boolean isDeceased) {
        if ("ALL".equals(rule)) return true;
        if ("LIVING".equals(rule)) return !isDeceased;
        return false; // NONE or default
    }

    private Person proxyPhotoUrl(Person person, String token) {
        if (person.avatarUrl() != null) {
            Matcher matcher = PHOTO_URL_PATTERN.matcher(person.avatarUrl());
            if (matcher.find()) return person.toBuilder().avatarUrl("/api/shares/" + token + "/photos/" + matcher.group(1)).build();
        }
        return person;
    }

    /**
     * 旧版默认配置序列化后带有 photo=NONE；测试环境遗留数据也按收紧后的 LIVING 处理。
     * 新版显式选择的 photo=NONE 不受影响。
     */
    private String resolvePhotoRule(JsonNode profile, String fallbackPhoto) {
        String photo = getRule(profile, "photo", "hideLivingSensitive", fallbackPhoto);
        boolean legacyDefault = "LIVING".equals(profile.path("dates").asText(null))
                && "LIVING".equals(profile.path("note").asText(null))
                && "NONE".equals(photo)
                && profile.path("photoProxy").asBoolean(false)
                && !profile.has("name") && !profile.has("gender") && !profile.has("clan") && !profile.has("titleName");
        return legacyDefault ? "LIVING" : photo;
    }

    /**
     * VIEWER 旧版默认配置曾序列化为 name=NONE。精确匹配旧默认形态时沿用新的安全默认，
     * 其他含自定义规则的配置仍尊重显式 NONE。
     */
    private String resolveNameRule(JsonNode profile, String fallbackName) {
        String name = getRule(profile, "name", null, fallbackName);
        boolean legacyDefault = "NONE".equals(name)
                && "LIVING".equals(profile.path("dates").asText(null))
                && "LIVING".equals(profile.path("note").asText(null))
                && ("LIVING".equals(profile.path("photo").asText(null))
                    || "NONE".equals(profile.path("photo").asText(null)))
                && "LIVING".equals(profile.path("gender").asText(null))
                && "LIVING".equals(profile.path("clan").asText(null))
                && "LIVING".equals(profile.path("titleName").asText(null))
                && (!profile.has("photoProxy") || profile.path("photoProxy").asBoolean(false))
                && (!profile.has("infoText") || "NONE".equals(profile.path("infoText").asText(null)));
        return legacyDefault ? fallbackName : name;
    }

    private RedactionProfile parseProfile(String json) {
        return parseProfile(json, DEFAULT_REDACTION_PROFILE);
    }

    private RedactionProfile parseProfile(String json, RedactionProfile fallback) {
        if (json == null || json.isBlank()) return fallback;
        try {
            JsonNode profile = objectMapper.readTree(json);
            if (profile == null || !profile.isObject()) return fallback;
            return new RedactionProfile(
                    getRule(profile, "dates", "hideLivingSensitive", fallback.dates()),
                    getRule(profile, "note", "hideLivingSensitive", fallback.note()),
                    resolvePhotoRule(profile, fallback.photo()),
                    resolveNameRule(profile, fallback.name()),
                    getRule(profile, "gender", "hideLivingSensitive", fallback.gender()),
                    getRule(profile, "clan", "hideLivingSensitive", fallback.clan()),
                    getRule(profile, "titleName", "hideLivingSensitive", fallback.titleName()),
                    !profile.path("photoProxy").isBoolean() || profile.path("photoProxy").booleanValue(),
                    getRule(profile, "infoText", null, fallback.infoText()));
        } catch (JsonProcessingException e) {
            return fallback;
        }
    }
}
