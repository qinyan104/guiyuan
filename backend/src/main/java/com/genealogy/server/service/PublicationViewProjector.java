package com.genealogy.server.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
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
    static final Map<String, Object> DEFAULT_REDACTION_PROFILE = Map.of(
            "dates", "LIVING",
            "note", "LIVING",
            "photo", "NONE",
            "photoProxy", true
    );

    private final ObjectMapper objectMapper;

    public PublicationViewProjector(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /**
     * Entry point for Share links.
     */
    public Map<String, Object> projectRedacted(Map<String, Object> fullData, ShareSubject subject, String token) {
        return projectRedacted(fullData, subject.getRedactionProfileJson(), token);
    }

    /**
     * General entry point for both share links and authorized collaborators.
     * @param fullData The full publication data map.
     * @param profileJson Redaction profile JSON string.
     * @param token Optional share token. If present, photo URLs will be proxied.
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> projectRedacted(Map<String, Object> fullData, String profileJson, String token) {
        Map<String, Object> profile = parseProfile(profileJson);
        
        // Granular rules: NONE, LIVING, ALL
        String datesRule = getRule(profile, "dates", "hideLivingSensitive", "LIVING");
        String noteRule = getRule(profile, "note", "hideLivingSensitive", "LIVING");
        String photoRule = getRule(profile, "photo", null, "NONE");
        
        boolean photoProxy = !Boolean.FALSE.equals(profile.get("photoProxy"));

        Map<String, Object> result = new LinkedHashMap<>(fullData);
        Map<String, Object> publication = new LinkedHashMap<>((Map<String, Object>) fullData.get("publication"));

        Map<String, Object> people = (Map<String, Object>) publication.get("people");
        if (people != null) {
            Map<String, Object> redactedPeople = new LinkedHashMap<>();
            for (Map.Entry<String, Object> entry : people.entrySet()) {
                Map<String, Object> person = new LinkedHashMap<>((Map<String, Object>) entry.getValue());
                
                redactLivingSensitive(person, datesRule, noteRule, photoRule);
                
                if (token != null && photoProxy) {
                    proxyPhotoUrl(person, token);
                }
                
                redactedPeople.put(entry.getKey(), person);
            }
            publication.put("people", redactedPeople);
        }

        result.put("publication", publication);
        return result;
    }

    private String getRule(Map<String, Object> profile, String key, String legacyKey, String defaultValue) {
        Object val = profile.get(key);
        if (val instanceof String s) return s;
        
        if (legacyKey != null) {
            Object legacyVal = profile.get(legacyKey);
            if (legacyVal instanceof Boolean b) {
                return b ? "LIVING" : "NONE";
            }
        }
        
        return defaultValue;
    }

    public Map<String, Object> projectPerson(Map<String, Object> input, String profileJson) {
        Map<String, Object> person = new LinkedHashMap<>(input);
        Map<String, Object> profile = parseProfile(profileJson);
        redactLivingSensitive(person,
                getRule(profile, "dates", "hideLivingSensitive", "LIVING"),
                getRule(profile, "note", "hideLivingSensitive", "LIVING"),
                getRule(profile, "photo", null, "NONE"));
        return person;
    }

    public String projectHistoryDetail(String detail, String profileJson) {
        Map<String, Object> profile = parseProfile(profileJson);
        try {
            JsonNode entries = objectMapper.readTree(detail == null ? "" : detail);
            if (entries == null || !entries.isArray()) return "族谱资料变更（详情已隐藏）";
            for (JsonNode entry : entries) {
                if (!entry.path("changes").isArray()) return "族谱资料变更（详情已隐藏）";
                for (JsonNode change : entry.path("changes")) {
                    if (!(change instanceof ObjectNode object)) return "族谱资料变更（详情已隐藏）";
                    String field = change.path("field").asText();
                    String rule = Set.of("birth", "death", "birthYear", "deathYear", "birthCalendar", "deathCalendar", "age")
                            .contains(field) ? getRule(profile, "dates", "hideLivingSensitive", "LIVING")
                            : "note".equals(field) ? getRule(profile, "note", "hideLivingSensitive", "LIVING")
                            : Set.of("avatarUrl", "photoId", "photoBase64").contains(field)
                            ? getRule(profile, "photo", null, "NONE") : "NONE";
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

    private void redactLivingSensitive(Map<String, Object> person, String datesRule, String noteRule, String photoRule) {
        Object deceased = person.get("deceased");
        boolean isDeceased = Boolean.TRUE.equals(deceased);

        if (shouldRedact(datesRule, isDeceased)) {
            person.put("birth", null);
            person.put("death", null);
            person.put("birthYear", null);
            person.put("deathYear", null);
            person.put("birthCalendar", null);
            person.put("deathCalendar", null);
            person.put("age", null);
        }

        if (shouldRedact(noteRule, isDeceased)) {
            person.put("note", null);
        }

        if (shouldRedact(photoRule, isDeceased)) {
            person.put("photoId", null);
            person.put("avatarUrl", null);
            person.put("photoBase64", null);
        }
    }

    public boolean canExposePhoto(String profileJson, Boolean deceased) {
        Map<String, Object> profile = parseProfile(profileJson);
        String photoRule = getRule(profile, "photo", null, "NONE");
        boolean isDeceased = Boolean.TRUE.equals(deceased);
        return !shouldRedact(photoRule, isDeceased);
    }

    private boolean shouldRedact(String rule, boolean isDeceased) {
        if ("ALL".equals(rule)) return true;
        if ("LIVING".equals(rule)) return !isDeceased;
        return false; // NONE or default
    }

    private void proxyPhotoUrl(Map<String, Object> person, String token) {
        Object avatarUrl = person.get("avatarUrl");
        if (avatarUrl instanceof String url) {
            Matcher matcher = PHOTO_URL_PATTERN.matcher(url);
            if (matcher.find()) {
                String photoId = matcher.group(1);
                person.put("avatarUrl", "/api/shares/" + token + "/photos/" + photoId);
            }
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseProfile(String json) {
        if (json == null || json.isBlank()) {
            return DEFAULT_REDACTION_PROFILE;
        }
        try {
            Map<String, Object> parsed = objectMapper.readValue(json, new TypeReference<>() {});
            return parsed != null ? parsed : DEFAULT_REDACTION_PROFILE;
        } catch (JsonProcessingException e) {
            return DEFAULT_REDACTION_PROFILE;
        }
    }
}
