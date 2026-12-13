package com.genealogy.server.gedcom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.FamilyUnit;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PublicationData;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GedcomAdversarialRoundTripTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final GedcomExporter exporter = new GedcomExporter();
    private final GedcomParser parser = new GedcomParser();
    private final PublicationService publications = mock(PublicationService.class);
    private final PersonRepository repository = mock(PersonRepository.class);
    private final GedcomImportService imports = new GedcomImportService(publications, mapper, repository);

    @Test
    void adversarialFixtureSurvivesExportParseAndImport() throws Exception {
        PublicationData original;
        try (InputStream fixture = getClass().getResourceAsStream("/fixtures/adversarial-chinese-genealogy.json")) {
            assertNotNull(fixture);
            original = mapper.readValue(fixture, PublicationData.class);
        }
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        exporter.export(original, output);
        String gedcom = output.toString(StandardCharsets.UTF_8);
        var parsed = parser.parse(new ByteArrayInputStream(output.toByteArray()));
        assertEquals(27, parsed.persons().size());
        assertEquals(11, parsed.families().size());
        assertTrue(parsed.warnings().isEmpty());
        assertTrue(gedcom.contains("2 PEDI adopted"));
        assertTrue(gedcom.contains("2 PEDI foster"));
        assertTrue(gedcom.contains("2 _REL co_heir"));
        assertTrue(gedcom.contains("2 _ROLE remarried"));
        PublicationData imported = imports.convertToPublicationData(parsed);
        var undatedPeople = imported.people().values().stream()
                .filter(p -> p.deceased() && p.death() == null)
                .map(p -> {
                    var entity = new com.genealogy.server.model.Person();
                    entity.setPersonId(p.id());
                    return entity;
                }).toList();
        when(repository.findByPublicationId(41L)).thenReturn(undatedPeople);

        when(publications.createPublication(anyLong(), anyString(), anyString(), any(), anyString(), anyString()))
                .thenReturn(41L);
        var result = imports.importAsNewPublication(new ByteArrayInputStream(output.toByteArray()), 1L);
        assertEquals(27, result.personCount());
        assertEquals(11, result.familyCount());
        ArgumentCaptor<PublicationData> saved = ArgumentCaptor.forClass(PublicationData.class);
        ArgumentCaptor<String> infoJson = ArgumentCaptor.forClass(String.class);
        verify(publications).createPublication(eq(1L), eq(original.title()), eq(original.subtitle()),
                saved.capture(), anyString(), infoJson.capture());
        PublicationData savedDocument = saved.getValue();
        assertEquals(original.info(), savedDocument.info());
        assertEquals(original.title(), imported.title());
        assertEquals(original.subtitle(), imported.subtitle());
        assertEquals(original.info(), imported.info());
        assertEquals(mapper.valueToTree(original.info()), mapper.readTree(infoJson.getValue()));
        assertEquals("f1", imported.focusFamilyId());

        Map<String, String> personIds = new LinkedHashMap<>();
        for (Person expected : original.people().values()) {
            Person actual = imported.people().values().stream()
                    .filter(p -> p.name().equals(expected.name())).findFirst().orElseThrow();
            personIds.put(expected.id(), actual.id());
            assertEquals(expected.birth() != null ? expected.birth() :
                    expected.birthYear() == null ? null : expected.birthYear().toString(), actual.birth(), expected.name());
            assertEquals(expected.death() != null ? expected.death() :
                    expected.deathYear() == null ? null : expected.deathYear().toString(), actual.death(), expected.name());
            assertEquals(expected.birthYear(), actual.birthYear(), expected.name());
            assertEquals(expected.deathYear(), actual.deathYear(), expected.name());
            assertEquals(expected.birthCalendar(), actual.birthCalendar(), expected.name());
            assertEquals(expected.deathCalendar(), actual.deathCalendar(), expected.name());
            assertEquals(expected.note(), actual.note(), expected.name());
            assertEquals(expected.titleName(), actual.titleName(), expected.name());
            assertEquals(expected.clan(), actual.clan(), expected.name());
            if (expected.deceased() != null) assertEquals(expected.deceased(), actual.deceased(), expected.name());
        }
        Map<String, String> familyIds = new LinkedHashMap<>();
        for (FamilyUnit expected : original.families().values()) {
            List<String> adultNames = names(original, expected.adults());
            FamilyUnit actual = imported.families().values().stream()
                    .filter(f -> names(imported, f.adults()).equals(adultNames))
                    .findFirst().orElseThrow();
            familyIds.put(expected.id(), actual.id());
            assertEquals(names(original, expected.children()), names(imported, actual.children()), expected.id());
            assertEquals(expected.branchMode(), actual.branchMode(), expected.id());
            assertEquals(remap(expected.childRelations(), personIds), actual.childRelations(), expected.id());
            assertEquals(remap(expected.adultRelations(), personIds), actual.adultRelations(), expected.id());
        }
        for (Person expected : original.people().values()) {
            assertEquals(familyIds.get(expected.primaryParentFamilyId()),
                    imported.people().get(personIds.get(expected.id())).primaryParentFamilyId(), expected.name());
        }
        assertEquals(3, imported.families().get(familyIds.get("f11")).adults().size());
        assertTrue(imported.people().get(personIds.get("p1")).note().contains("archive@huizhou.clan"));
    }

    @Test
    void mergeRemapsFamilyRelationsAndPrimaryParentReference() throws Exception {
        String source = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 养父
                0 @I2@ INDI
                1 NAME 继母
                0 @I3@ INDI
                1 NAME 养子
                1 FAMC @F1@
                2 PEDI adopted
                2 _PRIMARY Y
                0 @F1@ FAM
                1 HUSB @I1@
                1 WIFE @I2@
                2 _ROLE remarried
                1 CHIL @I3@
                0 TRLR
                """;
        Map<String, Person> people = new LinkedHashMap<>();
        people.put("p1", Person.builder().id("p1").name("原人物").build());
        Map<String, FamilyUnit> families = new LinkedHashMap<>();
        families.put("f1", new FamilyUnit("f1", List.of("p1"), List.of(), null));
        PublicationData existing = new PublicationData("原族谱", "", "f1", people, families, null);
        when(publications.loadPublication(7L)).thenReturn(new PublicationDetailResponse(7L, 2L, existing, null));

        imports.mergeIntoPublication(new ByteArrayInputStream(source.getBytes(StandardCharsets.UTF_8)), 7L);
        ArgumentCaptor<PublicationData> saved = ArgumentCaptor.forClass(PublicationData.class);
        verify(publications).updatePublication(eq(7L), eq(2L), eq("原族谱"), eq(""),
                saved.capture(), anyString(), nullable(String.class));
        PublicationData updated = saved.getValue();
        assertEquals("f1", updated.focusFamilyId());
        assertEquals(4, updated.people().size());
        FamilyUnit family = updated.families().values().stream().filter(f -> f.adults().size() == 2)
                .findFirst().orElseThrow();
        assertNotEquals("f1", family.id());
        assertEquals(Map.of(family.children().get(0), "adoptive"), family.childRelations());
        assertEquals(Map.of(family.adults().get(1), "remarried"), family.adultRelations());
        assertEquals(family.id(), updated.people().get(family.children().get(0)).primaryParentFamilyId());
    }

    @Test
    void importChoosesRootFamilyAndRetainsUnlinkedPersonWithFamilyRecords() throws Exception {
        String source = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 二代
                0 @I2@ INDI
                1 NAME 三代
                0 @I3@ INDI
                1 NAME 始祖
                0 @I4@ INDI
                1 NAME 旁支
                0 @F1@ FAM
                1 HUSB @I1@
                1 CHIL @I2@
                0 @F2@ FAM
                1 HUSB @I3@
                1 CHIL @I1@
                0 TRLR
                """;
        when(publications.createPublication(anyLong(), anyString(), anyString(), any(), anyString(), anyString()))
                .thenReturn(8L);
        imports.importAsNewPublication(new ByteArrayInputStream(source.getBytes(StandardCharsets.UTF_8)), 1L);
        ArgumentCaptor<PublicationData> saved = ArgumentCaptor.forClass(PublicationData.class);
        verify(publications).createPublication(anyLong(), anyString(), anyString(), saved.capture(), anyString(), anyString());
        PublicationData data = saved.getValue();
        assertEquals(4, data.people().size());
        assertEquals(3, data.families().size());
        assertEquals("始祖", data.people().get(data.families().get(data.focusFamilyId()).adults().get(0)).name());
        assertTrue(data.families().values().stream().anyMatch(f ->
                names(data, f.adults()).equals(List.of("旁支")) && f.children().isEmpty()));
    }

    @Test
    void parserUnescapesEveryTextValueIncludingContinuations() throws Exception {
        String source = """
                0 HEAD
                1 CHAR UTF-8
                1 _TITLE 家@@谱
                1 _SUBTITLE 重@@修
                1 _HALL 爱@@莲堂
                1 _ORIGIN 原@@籍
                1 _MOTTO 家@@训
                1 _DESC 简@@介
                1 _REVNOTE 修@@订
                0 @I1@ INDI
                1 NAME 张@@氏
                1 TITL 族@@长
                1 _CLAN 爱@@莲堂
                1 BIRT
                2 DATE 1900@@春
                1 NOTE 联系a@@b
                2 CONC @@c
                2 CONT 再见@@d
                0 @F1@ FAM
                1 HUSB @I1@
                1 NOTE 家@@谱
                2 CONT 续@@行
                0 TRLR
                """;
        var parsed = parser.parse(new ByteArrayInputStream(source.getBytes(StandardCharsets.UTF_8)));
        assertEquals("家@谱", parsed.header().title());
        assertEquals("重@修", parsed.header().subtitle());
        assertEquals("爱@莲堂", parsed.header().hallName());
        assertEquals("原@籍", parsed.header().ancestralOrigin());
        assertEquals("家@训", parsed.header().familyMotto());
        assertEquals("简@介", parsed.header().description());
        assertEquals("修@订", parsed.header().revisionNotes());
        var person = parsed.persons().get(0);
        assertEquals("张@氏", person.name());
        assertEquals("族@长", person.titleName());
        assertEquals("爱@莲堂", person.clan());
        assertEquals("1900@春", person.birthDate());
        assertEquals("联系a@b@c\n再见@d", person.note());
        assertEquals("家@谱\n续@行", parsed.families().get(0).note());
    }

    @Test
    void emptyFamilyRecordDoesNotReplaceALaterFamilyWhenAddingAnUnlinkedPerson() throws Exception {
        String source = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 有家之人
                0 @I2@ INDI
                1 NAME 无家之人
                0 @F1@ FAM
                0 @F2@ FAM
                1 HUSB @I1@
                0 TRLR
                """;
        when(publications.createPublication(anyLong(), anyString(), anyString(), any(), anyString(), anyString()))
                .thenReturn(8L);
        imports.importAsNewPublication(new ByteArrayInputStream(source.getBytes(StandardCharsets.UTF_8)), 1L);
        ArgumentCaptor<PublicationData> saved = ArgumentCaptor.forClass(PublicationData.class);
        verify(publications).createPublication(anyLong(), anyString(), anyString(), saved.capture(), anyString(), anyString());
        PublicationData data = saved.getValue();
        assertEquals(2, data.families().size());
        assertEquals("有家之人", data.people().get(data.families().get("f2").adults().get(0)).name());
        assertTrue(data.families().values().stream().anyMatch(f ->
                names(data, f.adults()).equals(List.of("无家之人"))));
    }

    @Test
    void referenceOnlyGedcomRetainsPedigreeAndPrimaryParent() throws Exception {
        String source = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 父
                1 FAMS @F8@
                0 @I2@ INDI
                1 NAME 子
                1 FAMC @F8@
                2 PEDI foster
                2 _PRIMARY Y
                0 TRLR
                """;
        when(publications.createPublication(anyLong(), anyString(), anyString(), any(), anyString(), anyString()))
                .thenReturn(9L);
        imports.importAsNewPublication(new ByteArrayInputStream(source.getBytes(StandardCharsets.UTF_8)), 1L);
        ArgumentCaptor<PublicationData> saved = ArgumentCaptor.forClass(PublicationData.class);
        verify(publications).createPublication(anyLong(), anyString(), anyString(), saved.capture(), anyString(), anyString());
        PublicationData data = saved.getValue();
        FamilyUnit family = data.families().get(data.focusFamilyId());
        String childId = family.children().get(0);
        assertEquals("foster", family.childRelations().get(childId));
        assertEquals(family.id(), data.people().get(childId).primaryParentFamilyId());
    }

    private static List<String> names(PublicationData data, List<String> ids) {
        return ids.stream().map(id -> data.people().get(id).name()).toList();
    }

    private static Map<String, String> remap(Map<String, String> original, Map<String, String> ids) {
        return original.entrySet().stream().collect(Collectors.toMap(e -> ids.get(e.getKey()), Map.Entry::getValue));
    }
}
