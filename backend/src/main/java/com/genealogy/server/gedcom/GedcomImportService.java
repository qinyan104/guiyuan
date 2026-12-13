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

        return new ImportResult(pubId, data.people().size(), data.families().size(), parsed.warnings());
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
                && (person.death() == null || person.death().isBlank());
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

            boolean isDeceased = gp.deceased() || (gp.deathDate() != null && !gp.deathDate().isBlank());
            String personName = (gp.name() != null && !gp.name().isBlank()) ? gp.name() : "未命名";

            people.put(personId, new Person(personId, personName, gender,
                    gp.birthDate(), gp.deathDate(),
                    DateTextParser.extractYear(gp.birthDate()).orElse(null),
                    DateTextParser.extractYear(gp.deathDate()).orElse(null),
                    gp.birthCalendar(), gp.deathCalendar(), isDeceased,
                    null, gp.titleName(), gp.clan(), gp.note(),
                    null, null, null, null, null));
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
        String focusFamilyId = families.keySet().stream()
                .filter(id -> !families.get(id).adults().isEmpty()
                        && !childIds.contains(families.get(id).adults().get(0)))
                .findFirst().orElseGet(() -> families.isEmpty() ? "" : families.keySet().iterator().next());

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
            // GEDCOM permits DEAT with no DATE: the death status is known, its date is not.
            if (!Boolean.TRUE.equals(person.deceased()) || (person.death() != null && !person.death().isBlank())) {
                DataValidationService.validatePersonLifeStatus(person.toMap());
            }
        }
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
