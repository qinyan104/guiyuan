package com.genealogy.server.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PersonBuilder;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.genealogy.server.auth.ShareSubject;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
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
     */
    private record RedactionProfile(String dates, String note, String photo, boolean photoProxy) {}

    static final RedactionProfile DEFAULT_REDACTION_PROFILE = new RedactionProfile("LIVING", "LIVING", "NONE", true);

    private final ObjectMapper objectMapper;

    public PublicationViewProjector(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /**
     * Entry point for Share links.
     */
    public PublicationDetailResponse projectRedacted(PublicationDetailResponse fullData, ShareSubject subject, String token) {
        return projectRedacted(fullData, subject.getRedactionProfileJson(), token);
    }

    public PublicationDetailResponse projectRedacted(PublicationDetailResponse fullData, String profileJson, String token) {
        RedactionProfile profile = parseProfile(profileJson);
        Map<String, Person> people = fullData.publication().people();
        if (people == null) return fullData;
        Map<String, Person> redactedPeople = new LinkedHashMap<>();
        for (Map.Entry<String, Person> entry : people.entrySet()) {
            Person person = redactLivingSensitive(entry.getValue(), profile.dates(), profile.note(), profile.photo());
            if (token != null && profile.photoProxy()) person = proxyPhotoUrl(person, token);
            redactedPeople.put(entry.getKey(), person);
        }
        return fullData.withPublication(fullData.publication().withEntities(redactedPeople, fullData.publication().families()));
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
        return redactLivingSensitive(input, profile.dates(), profile.note(), profile.photo());
    }

    public String projectHistoryDetail(String detail, String profileJson) {
        RedactionProfile profile = parseProfile(profileJson);
        try {
            JsonNode entries = objectMapper.readTree(detail == null ? "" : detail);
            if (entries == null || !entries.isArray()) return "族谱资料变更（详情已隐藏）";
            for (JsonNode entry : entries) {
                if (!entry.path("changes").isArray()) return "族谱资料变更（详情已隐藏）";
                for (JsonNode change : entry.path("changes")) {
                    if (!(change instanceof ObjectNode object)) return "族谱资料变更（详情已隐藏）";
                    String field = change.path("field").asText();
                    String rule = Set.of("birth", "death", "birthYear", "deathYear", "birthCalendar", "deathCalendar", "age")
                            .contains(field) ? profile.dates()
                            : "note".equals(field) ? profile.note()
                            : Set.of("avatarUrl", "photoId", "photoBase64").contains(field)
                            ? profile.photo() : "NONE";
                    // 审计摘要没有可信的历史生存状态；LIVING 对旧值与新值均按敏感处理。
                    if (shouldRedact(rule, false)) {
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

    private Person redactLivingSensitive(Person person, String datesRule, String noteRule, String photoRule) {
        boolean isDeceased = Boolean.TRUE.equals(person.deceased());
        PersonBuilder result = person.toBuilder();
        if (shouldRedact(datesRule, isDeceased)) {
            result.birth(null).death(null).birthYear(null).deathYear(null)
                    .birthCalendar(null).deathCalendar(null).age(null);
        }
        if (shouldRedact(noteRule, isDeceased)) result.note(null);
        if (shouldRedact(photoRule, isDeceased)) result.photoId(null).avatarUrl(null).photoBase64(null);
        return result.build();
    }

    public boolean canExposePhoto(String profileJson, Boolean deceased) {
        RedactionProfile profile = parseProfile(profileJson);
        return !shouldRedact(profile.photo(), Boolean.TRUE.equals(deceased));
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

    private RedactionProfile parseProfile(String json) {
        if (json == null || json.isBlank()) return DEFAULT_REDACTION_PROFILE;
        try {
            JsonNode profile = objectMapper.readTree(json);
            if (profile == null || !profile.isObject()) return DEFAULT_REDACTION_PROFILE;
            return new RedactionProfile(getRule(profile, "dates", "hideLivingSensitive", "LIVING"),
                    getRule(profile, "note", "hideLivingSensitive", "LIVING"),
                    getRule(profile, "photo", null, "NONE"), !profile.path("photoProxy").isBoolean()
                    || profile.path("photoProxy").booleanValue());
        } catch (JsonProcessingException e) {
            return DEFAULT_REDACTION_PROFILE;
        }
    }
}
