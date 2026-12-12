package com.genealogy.server.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.model.Person;
import com.genealogy.server.dto.UpdatePersonRequest;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class PersonDiffService {

    private final ObjectMapper objectMapper;

    public PersonDiffService(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    /** @deprecated use {@link PublicationService.SaveResult#personDiff()} from updatePublication/updatePerson instead */
    @Deprecated
    public String getLastPersonDiff() { return null; }

    private record PersonChange(String personName, String personId, List<Map<String, String>> changes) {}

    public String computePersonDiff(Map<String, com.genealogy.server.types.Person> people, Map<String, Person> dbPersonCache) {
        if (people == null || people.isEmpty()) return "[]";
        if (dbPersonCache == null || dbPersonCache.isEmpty()) return "[]";

        List<PersonChange> personChanges = new ArrayList<>();

        for (var entry : people.entrySet()) {
            if (personChanges.size() >= 50) break;

            String personId = entry.getKey();
            var incoming = entry.getValue();
            Person existing = dbPersonCache.get(personId);
            if (existing == null) continue;

            List<Map<String, String>> fieldChanges = new ArrayList<>();

            diffField(fieldChanges, "name", "姓名", existing.getName(), incoming.name());
            diffField(fieldChanges, "gender", "性别", existing.getGender(), incoming.gender());
            diffField(fieldChanges, "birth", "出生", existing.getBirth(), incoming.birth());
            diffField(fieldChanges, "death", "去世", existing.getDeath(), incoming.death());
            diffField(fieldChanges, "deceased", "在世",
                    existing.getDeceased() != null ? String.valueOf(existing.getDeceased()) : null,
                    incoming.deceased() != null ? String.valueOf(incoming.deceased()) : null);
            diffField(fieldChanges, "age", "年龄", existing.getAge(), incoming.age());
            diffField(fieldChanges, "titleName", "字/号", existing.getTitleName(), incoming.titleName());
            diffField(fieldChanges, "clan", "氏族", existing.getClan(), incoming.clan());
            diffField(fieldChanges, "note", "备注", existing.getNote(), incoming.note());
            diffAvatarField(fieldChanges, existing.getPhotoId(), incoming.avatarUrl());

            if (!fieldChanges.isEmpty()) {
                int limit = Math.min(fieldChanges.size(), 10);
                personChanges.add(new PersonChange(existing.getName() != null ? existing.getName() : personId,
                        personId, new ArrayList<>(fieldChanges.subList(0, limit))));
            }
        }

        try {
            String json = objectMapper.writeValueAsString(personChanges);
            while (json.length() > 500 && personChanges.size() > 1) {
                personChanges.remove(personChanges.size() - 1);
                json = objectMapper.writeValueAsString(personChanges);
            }
            if (json.length() > 500 && !personChanges.isEmpty()) {
                // 单条人物变更超长时截断字段值预览，保留变更摘要而不静默丢弃
                PersonChange first = personChanges.get(0);
                List<Map<String, String>> changes = first.changes();
                if (changes != null) {
                    for (Map<String, String> c : changes) {
                        truncateFieldPreview(c, "old", 40);
                        truncateFieldPreview(c, "new", 40);
                    }
                    if (changes.size() > 3) {
                        personChanges.set(0, new PersonChange(first.personName(), first.personId(),
                                new ArrayList<>(changes.subList(0, 3))));
                    }
                }
                json = objectMapper.writeValueAsString(personChanges);
                if (json.length() > 500) {
                    personChanges.set(0, new PersonChange(first.personName(), first.personId(), List.of()));
                    json = objectMapper.writeValueAsString(personChanges);
                }
            }
            return json;
        } catch (Exception e) {
            return "[]";
        }
    }

    public String computeSinglePersonDiff(Person existing, UpdatePersonRequest body, String personId) {
        List<Map<String, String>> changes = new ArrayList<>();
        if (body.hasField("name")) {
            diffField(changes, "name", "姓名", existing.getName(), asStringOrNull(body.getName()));
        }
        if (body.hasField("gender")) {
            diffField(changes, "gender", "性别", existing.getGender(), asStringOrNull(body.getGender()));
        }
        if (body.hasField("birth")) {
            diffField(changes, "birth", "出生", existing.getBirth(), asStringOrNull(body.getBirth()));
        }
        if (body.hasField("death")) {
            diffField(changes, "death", "去世", existing.getDeath(), asStringOrNull(body.getDeath()));
        }
        if (body.hasField("deceased")) {
            diffField(changes, "deceased", "在世",
                    existing.getDeceased() != null ? String.valueOf(existing.getDeceased()) : null,
                    body.getDeceased() != null ? String.valueOf(body.getDeceased()) : null);
        }
        if (body.hasField("age")) {
            diffField(changes, "age", "年龄", existing.getAge(), asStringOrNull(body.getAge()));
        }
        if (body.hasField("titleName")) {
            diffField(changes, "titleName", "字/号", existing.getTitleName(), asStringOrNull(body.getTitleName()));
        }
        if (body.hasField("clan")) {
            diffField(changes, "clan", "氏族", existing.getClan(), asStringOrNull(body.getClan()));
        }
        if (body.hasField("note")) {
            diffField(changes, "note", "备注", existing.getNote(), asStringOrNull(body.getNote()));
        }
        if (body.hasField("avatarUrl")) {
            diffAvatarField(changes, existing.getPhotoId(), asStringOrNull(body.getAvatarUrl()));
        }

        if (changes.isEmpty()) return "[]";

        PersonChange entry = new PersonChange(existing.getName() != null ? existing.getName() : personId,
                personId, changes);

        try {
            return objectMapper.writeValueAsString(List.of(entry));
        } catch (Exception e) {
            return "[]";
        }
    }

    private String asStringOrNull(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private void truncateFieldPreview(Map<String, String> entry, String key, int maxLen) {
        String val = entry.get(key);
        if (val != null && val.length() > maxLen) {
            entry.put(key, val.substring(0, maxLen) + "...");
        }
    }

    void diffField(List<Map<String, String>> changes, String field, String label,
            String oldVal, String newVal) {
        String o = oldVal != null ? oldVal : "";
        String n = newVal != null ? newVal : "";
        if (!o.equals(n)) {
            Map<String, String> c = new LinkedHashMap<>();
            c.put("field", field);
            c.put("fieldLabel", label);
            c.put("old", o);
            c.put("new", n);
            changes.add(c);
        }
    }

    void diffAvatarField(List<Map<String, String>> changes, Long oldPhotoId, String newAvatarUrl) {
        String o = oldPhotoId != null ? "已有头像" : "";
        String n = (newAvatarUrl != null && !newAvatarUrl.isEmpty()) ? "已更新" : "";
        if (!o.equals(n)) {
            Map<String, String> c = new LinkedHashMap<>();
            c.put("field", "avatarUrl");
            c.put("fieldLabel", "头像");
            c.put("old", o);
            c.put("new", n.isEmpty() ? "已移除" : "已更新");
            changes.add(c);
        }
    }
}
