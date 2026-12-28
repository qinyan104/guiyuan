package com.genealogy.server.gedcom;

import com.genealogy.server.gedcom.GedcomRecord.GedcomFamily;
import com.genealogy.server.gedcom.GedcomRecord.GedcomPerson;
import com.genealogy.server.gedcom.GedcomRecord.ParseResult;
import com.genealogy.server.service.DataValidationService;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.FamilyUnit;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.types.PublicationInfo;
import com.genealogy.server.util.DateTextParser;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;

/**
 * GEDCOM 导入服务
 *
 * 流程：解析 GEDCOM → 构建 PublicationData → 校验 → 写入数据库
 */
@Service
public class GedcomImportService {

    private static final Logger log = LoggerFactory.getLogger(GedcomImportService.class);

    private final GedcomParser parser = new GedcomParser();
    private final PublicationService publicationService;
    private final PersonRepository personRepository;
    private final ObjectMapper objectMapper;

    public GedcomImportService(PublicationService publicationService, ObjectMapper objectMapper,
                               PersonRepository personRepository) {
        this.publicationService = publicationService;
        this.objectMapper = objectMapper;
        this.personRepository = personRepository;
    }

    public record ImportResult(
        Long pubId,
        int personCount,
        int familyCount,
        List<String> warnings
    ) {}

    /**
     * 导入 GEDCOM 文件为新族谱
     */
    @Transactional
    public ImportResult importAsNewPublication(InputStream file, Long userId) throws IOException {
        ParseResult parsed = parser.parse(file);
        PublicationData data = convertToPublicationData(parsed);

        // 校验
        validate(data);

        // 序列化 settings 和 info
        String settingsJson = defaultSettingsJson();
        String infoJson = data.info() != null
                ? objectMapper.writeValueAsString(data.info()) : buildInfoJson(data.title());

        // 写入数据库
        Long pubId = publicationService.createPublication(
            userId,
            data.title(),
            data.subtitle(),
            forPublicationWriter(data),
            settingsJson,
            infoJson
        );
        restoreUndatedDeaths(pubId, data);

        log.info("GEDCOM 导入完成: pubId={}, {} 人, {} 家庭, {} 条警告",
            pubId, data.people().size(), data.families().size(), parsed.warnings().size());

        List<String> warnings = new ArrayList<>(parsed.warnings());
        warnings.addAll(droppedDataWarnings(parsed));
        return new ImportResult(pubId, data.people().size(), data.families().size(), warnings);
    }

    /**
     * 合并导入 GEDCOM 到现有族谱
     * 文件内编号不代表跨文件人物身份，导入的人物和家庭全部分配新编号。
     */
    @Transactional
    public ImportResult mergeIntoPublication(InputStream file, Long pubId) throws IOException {
        ParseResult parsed = parser.parse(file);
        PublicationData gedcomData = convertToPublicationData(parsed);

        // 加载现有数据
        var existing = publicationService.loadPublication(pubId);
        PublicationData document = existing.publication();
        Map<String, Person> people = new LinkedHashMap<>(document.people());
        Map<String, FamilyUnit> families = new LinkedHashMap<>(document.families());
        Map<String, String> personIds = allocateImportIds(people.keySet(), gedcomData.people().keySet(), "p");
        Map<String, String> familyIds = allocateImportIds(families.keySet(), gedcomData.families().keySet(), "f");

        // Imports append records; keep existing photo and mount metadata intact.
        gedcomData.people().forEach((id, person) -> {
            var builder = person.toBuilder().id(personIds.get(id));
            String familyId = familyIds.get(person.primaryParentFamilyId());
            if (familyId != null) builder.primaryParentFamilyId(familyId);
            people.put(personIds.get(id), builder.build());
        });
        gedcomData.families().forEach((id, family) -> {
            String familyId = familyIds.get(id);
            families.put(familyId, new FamilyUnit(familyId,
                    family.adults().stream().map(personIds::get).toList(),
                    family.children().stream().map(personIds::get).toList(), family.branchMode(),
                    remapRelations(family.childRelations(), personIds),
                    remapRelations(family.adultRelations(), personIds)));
        });
        int newPersons = gedcomData.people().size();
        int newFamilies = gedcomData.families().size();

        String settingsJson = existing.settings() != null
                ? objectMapper.writeValueAsString(existing.settings()) : defaultSettingsJson();
        String infoJson = document.info() != null ? objectMapper.writeValueAsString(document.info()) : null;
        PublicationData merged = document.withEntities(people, families);
        publicationService.updatePublication(pubId, existing.revision(), document.title(), document.subtitle(),
                forPublicationWriter(merged), settingsJson, infoJson);
        restoreUndatedDeaths(pubId, merged);

        List<String> warnings = new ArrayList<>(parsed.warnings());
        warnings.addAll(droppedDataWarnings(parsed));
        warnings.add(0, String.format("合并完成：新增 %d 个人物，%d 个家庭", newPersons, newFamilies));

        return new ImportResult(pubId, newPersons, newFamilies, warnings);
    }

    /**
     * The general editor requires a date for every deceased person. GEDCOM permits DEAT
     * without DATE, so mask only those statuses during its validation, then restore
     * them on the saved rows within this import transaction.
     */
    private PublicationData forPublicationWriter(PublicationData data) {
        Map<String, Person> people = new LinkedHashMap<>(data.people());
        people.replaceAll((id, person) -> undatedDeceased(person)
                ? person.toBuilder().deceased(false).build() : person);
        return data.withEntities(people, data.families());
    }

    private void restoreUndatedDeaths(Long pubId, PublicationData data) {
        Set<String> undatedIds = new HashSet<>();
        data.people().forEach((id, person) -> {
            if (undatedDeceased(person)) undatedIds.add(id);
        });
        if (undatedIds.isEmpty()) return;
        for (var person : personRepository.findByPublicationId(pubId)) {
            if (undatedIds.remove(person.getPersonId())) person.setDeceased(true);
        }
        if (!undatedIds.isEmpty()) throw new IllegalStateException("GEDCOM 已故人物未保存: " + undatedIds);
        personRepository.flush();
    }

    private boolean undatedDeceased(Person person) {
        return Boolean.TRUE.equals(person.deceased())
                && (person.death() == null || person.death().isBlank())
                && person.deathYear() == null
                && (person.deathCalendar() == null || person.deathCalendar().isBlank());
    }

    /** GEDCOM 文件里的本地服务路径可能指向其他族谱的私有资源，导入时默认清空。 */
    private String sanitizeImportedAvatar(String avatarUrl) {
        if (avatarUrl == null || avatarUrl.isBlank()) return null;
        String trimmed = avatarUrl.trim();
        if (trimmed.contains("/api/photos/") || trimmed.contains("/uploads/")) return null;
        if (trimmed.startsWith("data:image/") || trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
            return trimmed;
        }
        return null;
    }

    private Map<String, String> remapRelations(Map<String, String> relations, Map<String, String> personIds) {
        Map<String, String> mapped = new LinkedHashMap<>();
        relations.forEach((personId, relation) -> {
            String newId = personIds.get(personId);
            if (newId != null) mapped.put(newId, relation);
        });
        return mapped;
    }

    private Map<String, String> allocateImportIds(Set<String> existingIds, Set<String> importedIds, String prefix) {
        Map<String, String> mapping = new LinkedHashMap<>();
        int counter = 0;
        for (String id : importedIds) {
            String nextId;
            do {
                nextId = prefix + (++counter);
            } while (existingIds.contains(nextId));
            mapping.put(id, nextId);
        }
        return mapping;
    }

    /**
     * 将 GEDCOM 解析结果转换为归源 PublicationData
     */
    PublicationData convertToPublicationData(ParseResult parsed) {
        Map<String, Person> people = new LinkedHashMap<>();
        Map<String, FamilyUnit> families = new LinkedHashMap<>();

        // 构建 GEDCOM ID → 归源 personId 的映射
        // 归源 personId 格式：p1, p2, p3...
        Map<String, String> gedIdToPersonId = new LinkedHashMap<>();
        int personCounter = 0;
        for (GedcomPerson gp : parsed.persons()) {
            String personId = "p" + (++personCounter);
            gedIdToPersonId.put(gp.id(), personId);

            String gender = switch (gp.sex() != null ? gp.sex() : "U") {
                case "M" -> "male";
                case "F" -> "female";
                default -> "unknown";
            };

            // 归源专有字段由 `_` 自定义标签承载；缺标签时回退到标准标签推导。
            Map<String, String> tags = gp.customTags();
            String rawName = decodeName(tags.get("_NAME"));
            String personName = (rawName != null && !rawName.isBlank()) ? rawName
                    : (gp.name() != null && !gp.name().isBlank()) ? gp.name() : "未命名";
            boolean birthYearOnly = isYes(tags.get("_BYEARONLY"));
            boolean deathYearOnly = isYes(tags.get("_DYEARONLY"));
            String birth = birthYearOnly ? null : gp.birthDate();
            String death = deathYearOnly ? null : gp.deathDate();
            Integer birthYear = intOrNull(tags.get("_BYEAR"));
            if (!tags.containsKey("_BYEAR") && !tags.containsKey("_BYEARONLY")) {
                birthYear = DateTextParser.extractYear(birth).orElse(null);
            }
            Integer deathYear = intOrNull(tags.get("_DYEAR"));
            if (!tags.containsKey("_DYEAR") && !tags.containsKey("_DYEARONLY")) {
                deathYear = DateTextParser.extractYear(death).orElse(null);
            }
            boolean explicitDeceased = tags.containsKey("_DECEASED");
            boolean isDeceased = explicitDeceased ? isYes(tags.get("_DECEASED")) : gp.deceased()
                    || (death != null && !death.isBlank())
                    || deathYear != null
                    || (gp.deathCalendar() != null && !gp.deathCalendar().isBlank());

            Person person = new Person(personId, personName, gender,
                    birth, death, birthYear, deathYear,
                    gp.birthCalendar(), gp.deathCalendar(), isDeceased,
                    tags.get("_AGE"), gp.titleName(), gp.clan(), gp.note(),
                    tags.get("_HIGHLIGHT"), null, null, null, null);
            String avatarUrl = sanitizeImportedAvatar(tags.get("_AVATAR"));
            if (avatarUrl != null) {
                person = person.toBuilder().avatarUrl(avatarUrl).build();
            }
            people.put(personId, person);
        }

        Map<String, String> gedIdToFamilyId = new LinkedHashMap<>();
        if (!parsed.families().isEmpty()) {
            int familyCounter = 0;
            for (GedcomFamily gf : parsed.families()) {
                String familyId = "f" + (++familyCounter);
                gedIdToFamilyId.put(gf.id(), familyId);
                List<String> adults = gf.adultIds().stream()
                        .map(gedIdToPersonId::get).filter(Objects::nonNull).toList();
                List<String> children = gf.childrenIds().stream()
                        .map(gedIdToPersonId::get).filter(Objects::nonNull).toList();
                if (!adults.isEmpty() || !children.isEmpty()) {
                    families.put(familyId, new FamilyUnit(familyId, adults, children, gf.branchMode(),
                            remapRelations(gf.childRelations(), gedIdToPersonId),
                            remapRelations(gf.adultRelations(), gedIdToPersonId)));
                }
            }
        } else {
            // Some GEDCOM files contain only individual-side FAMS/FAMC references.
            buildFamiliesFromReferences(parsed, gedIdToPersonId, families, gedIdToFamilyId);
        }

        for (GedcomPerson gp : parsed.persons()) {
            String familyId = gedIdToFamilyId.get(gp.primaryParentFamilyId());
            if (familyId != null && families.containsKey(familyId)) {
                String personId = gedIdToPersonId.get(gp.id());
                people.put(personId, people.get(personId).toBuilder().primaryParentFamilyId(familyId).build());
            }
        }

        // Family records and person references are both optional; preserve unrelated people.
        Set<String> linkedPersonIds = new HashSet<>();
        for (FamilyUnit family : families.values()) {
            linkedPersonIds.addAll(family.adults());
            linkedPersonIds.addAll(family.children());
        }
        int orphanCounter = Math.max(parsed.families().size(), gedIdToFamilyId.size());
        for (String personId : people.keySet()) {
            if (!linkedPersonIds.contains(personId)) {
                String familyId = "f" + (++orphanCounter);
                families.put(familyId, new FamilyUnit(familyId, List.of(personId), List.of(), null));
            }
        }

        Set<String> childIds = new HashSet<>();
        for (FamilyUnit family : families.values()) childIds.addAll(family.children());
        String inferredFocusFamilyId = families.keySet().stream()
                .filter(id -> !families.get(id).adults().isEmpty()
                        && !childIds.contains(families.get(id).adults().get(0)))
                .findFirst().orElseGet(() -> families.isEmpty() ? "" : families.keySet().iterator().next());
        String focusFamilyId = gedIdToFamilyId.getOrDefault(headerFocusId(parsed.header().focusFamilyId()), inferredFocusFamilyId);

        var header = parsed.header();
        String title = header.title() != null ? header.title() : "GEDCOM 导入 - " + people.size() + " 人";
        String subtitle = header.subtitle() != null ? header.subtitle() : "";
        PublicationInfo info = header.hallName() != null || header.ancestralOrigin() != null
                || header.familyMotto() != null || header.description() != null
                || header.revisionNotes() != null
                ? new PublicationInfo(header.description(), header.ancestralOrigin(), header.hallName(),
                        header.familyMotto(), header.revisionNotes(), Map.of()) : null;
        return new PublicationData(title, subtitle, focusFamilyId, people, families, info, null, null);
    }

    private String headerFocusId(String focusValue) {
        if (focusValue == null || focusValue.isBlank()) return "";
        return focusValue.trim();
    }

    /**
     * 从 FAMS/FAMC 引用中重建家庭结构
     * 适用于没有 FAM 记录的 GEDCOM 文件
     */
    private void buildFamiliesFromReferences(ParseResult parsed,
            Map<String, String> gedIdToPersonId,
            Map<String, FamilyUnit> families,
            Map<String, String> gedIdToFamilyId) {
        // 收集所有 FAMS 引用，将同一家庭的配偶和子女关联
        Map<String, List<String>> famsGroups = new LinkedHashMap<>(); // FAMS ref → [personIds]
        Map<String, List<String>> famcGroups = new LinkedHashMap<>(); // FAMC ref → [personIds]

        for (GedcomPerson gp : parsed.persons()) {
            String pid = gedIdToPersonId.get(gp.id());
            if (pid == null) continue;

            for (String famsRef : gp.familySpouseIds()) {
                famsGroups.computeIfAbsent(famsRef, k -> new ArrayList<>()).add(pid);
            }
            for (String famcRef : gp.familyChildIds()) {
                famcGroups.computeIfAbsent(famcRef, k -> new ArrayList<>()).add(pid);
            }
        }

        // 合并 FAMS 和 FAMC 引用
        Set<String> allRefs = new LinkedHashSet<>();
        allRefs.addAll(famsGroups.keySet());
        allRefs.addAll(famcGroups.keySet());

        int familyCounter = 0;
        for (String ref : allRefs) {
            String familyId = "f" + (++familyCounter);
            List<String> adults = famsGroups.getOrDefault(ref, List.of());
            List<String> children = famcGroups.getOrDefault(ref, List.of());

            if (!adults.isEmpty() || !children.isEmpty()) {
                Map<String, String> childRelations = new LinkedHashMap<>();
                for (GedcomPerson person : parsed.persons()) {
                    String relation = person.familyChildRelations().get(ref);
                    if (relation != null) childRelations.put(gedIdToPersonId.get(person.id()), relation);
                }
                gedIdToFamilyId.put(ref, familyId);
                families.put(familyId, new FamilyUnit(familyId, new ArrayList<>(adults),
                        new ArrayList<>(children), null, childRelations, Map.of()));
            }
        }
    }

    /**
     * 数据校验
     */
    private void validate(PublicationData data) {
        // 构建 childToParents 映射用于多父母循环检测
        Map<String, List<String>> childToParents = new HashMap<>();
        for (FamilyUnit fam : data.families().values()) {
            if (!fam.adults().isEmpty()) {
                for (String childId : fam.children()) {
                    childToParents.computeIfAbsent(childId, ignored -> new ArrayList<>()).addAll(fam.adults());
                }
            }
        }
        DataValidationService.checkCircularAncestryMultiParent(childToParents);

        // 校验每个人物的日期
        for (Person person : data.people().values()) {
            DataValidationService.validatePersonDates(person);
            // GEDCOM 允许 DEAT 无 DATE；有死亡年份或历法时也视为已有死亡信息。
            boolean hasDeathInfo = (person.death() != null && !person.death().isBlank())
                    || person.deathYear() != null
                    || (person.deathCalendar() != null && !person.deathCalendar().isBlank());
            if (!Boolean.TRUE.equals(person.deceased()) || hasDeathInfo) {
                DataValidationService.validatePersonLifeStatus(person.toMap());
            }
        }
    }

    private static boolean isYes(String value) {
        return value != null && "Y".equalsIgnoreCase(value.trim());
    }

    private static String decodeName(String value) {
        if (value == null) return null;
        StringBuilder decoded = new StringBuilder();
        boolean escaping = false;
        for (int i = 0; i < value.length(); i++) {
            char ch = value.charAt(i);
            if (escaping) {
                decoded.append(ch == 'n' ? '\n' : ch);
                escaping = false;
            } else if (ch == '\\') {
                escaping = true;
            } else {
                decoded.append(ch);
            }
        }
        if (escaping) decoded.append('\\');
        return decoded.toString();
    }

    private static Integer intOrNull(String value) {
        if (value == null || value.isBlank() || "NONE".equalsIgnoreCase(value.trim())) return null;
        try {
            return Integer.valueOf(value.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 本系统尚无字段承载的 GEDCOM 数据：不能静默丢弃，必须作为导入警告返回。
     */
    private List<String> droppedDataWarnings(ParseResult parsed) {
        int places = 0;
        for (GedcomPerson gp : parsed.persons()) {
            if (gp.birthPlace() != null && !gp.birthPlace().isBlank()) places++;
            if (gp.deathPlace() != null && !gp.deathPlace().isBlank()) places++;
        }
        int familyNotes = (int) parsed.families().stream()
                .filter(family -> family.note() != null && !family.note().isBlank())
                .count();
        List<String> warnings = new ArrayList<>();
        if (places > 0) {
            warnings.add(String.format("GEDCOM 中有 %d 处生卒地点信息，本系统暂不支持保存，已跳过", places));
        }
        if (familyNotes > 0) {
            warnings.add(String.format("GEDCOM 中有 %d 条家庭备注，本系统暂不支持保存，已跳过", familyNotes));
        }
        return warnings;
    }

    private String defaultSettingsJson() {
        try {
            Map<String, Object> settings = new LinkedHashMap<>();
            settings.put("paper", "A4");
            settings.put("layoutMode", "modern");
            settings.put("cardWidth", 156);
            settings.put("generationGap", 160);
            settings.put("siblingGap", 80);
            settings.put("partnerGap", 96);
            settings.put("fontScale", 1.0);
            settings.put("zoom", 0.75);
            settings.put("showCard", true);
            settings.put("showBirth", true);
            settings.put("showDeath", true);
            settings.put("showAge", false);
            settings.put("showNote", false);
            settings.put("showStatus", true);
            settings.put("showLineage", false);
            settings.put("showPhoto", true);
            settings.put("paddingX", 120);
            settings.put("paddingY", 80);
            return objectMapper.writeValueAsString(settings);
        } catch (JsonProcessingException e) {
            return "{}";
        }
    }

    private String buildInfoJson(String title) {
        try {
            return objectMapper.writeValueAsString(Map.of(
                "description", "通过 GEDCOM 文件导入"
            ));
        } catch (JsonProcessingException e) {
            return "{}";
        }
    }
}
