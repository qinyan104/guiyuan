package com.genealogy.server.gedcom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.FamilyUnit;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PublicationData;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class GedcomAdversarialPersistenceTest {
    @Autowired private GedcomImportService imports;
    @Autowired private PublicationService publications;
    @Autowired private ObjectMapper mapper;

    private Long publicationId;

    @AfterEach
    void cleanup() {
        if (publicationId != null) publications.deletePublication(publicationId);
    }

    @Test
    void unknownDeathDatesAndRelationsSurviveDatabaseCreateAndMerge() throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        try (InputStream fixture = getClass().getResourceAsStream("/fixtures/adversarial-chinese-genealogy.json")) {
            assertNotNull(fixture);
            new GedcomExporter().export(mapper.readValue(fixture, PublicationData.class), output);
        }
        byte[] gedcom = output.toByteArray();
        publicationId = imports.importAsNewPublication(new ByteArrayInputStream(gedcom), 1L).pubId();

        PublicationData created = publications.loadPublication(publicationId).publication();
        assertEquals(27, created.people().size());
        assertEquals(11, created.families().size());
        assertEquals("爱莲堂", created.info().hallName());
        assertEquals("光绪戊戌至丙午五世同堂全录", created.subtitle());
        Person noDeathDate = created.people().values().stream()
                .filter(person -> person.name().equals("程氏淑贞")).findFirst().orElseThrow();
        assertTrue(noDeathDate.deceased());
        assertNull(noDeathDate.death());
        FamilyUnit threeAdults = created.families().values().stream()
                .filter(family -> family.adults().size() == 3).findFirst().orElseThrow();
        assertEquals(List.of("周明德", "李慧", "赵敏"), threeAdults.adults().stream()
                .map(id -> created.people().get(id).name()).toList());

        imports.mergeIntoPublication(new ByteArrayInputStream(gedcom), publicationId);
        PublicationData merged = publications.loadPublication(publicationId).publication();
        assertEquals(54, merged.people().size());
        assertEquals(22, merged.families().size());
        assertEquals(2, merged.people().values().stream()
                .filter(person -> person.name().equals("程氏淑贞") && person.deceased() && person.death() == null)
                .count());
        assertEquals(2, merged.families().values().stream()
                .filter(family -> family.childRelations().containsValue("adoptive")).count());
        assertEquals(2, merged.families().values().stream()
                .filter(family -> family.adultRelations().containsValue("remarried")).count());
    }
}
