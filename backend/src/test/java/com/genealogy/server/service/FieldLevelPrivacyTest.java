package com.genealogy.server.service;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.dto.PublicationDetailResponse;
import com.genealogy.server.auth.ShareSubject;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

public class FieldLevelPrivacyTest {

    private PublicationViewProjector viewProjector;
    private Map<String, Object> testData;

    @BeforeEach
    void setUp() {
        viewProjector = new PublicationViewProjector(new ObjectMapper());
        
        testData = new HashMap<>();
        Map<String, Object> publication = new HashMap<>();
        Map<String, Object> people = new HashMap<>();
        
        // Living person
        Map<String, Object> living = new HashMap<>();
        living.put("id", "p1");
        living.put("name", "张三");
        living.put("gender", "male");
        living.put("clan", "清河堂");
        living.put("titleName", "字伯常");
        living.put("deceased", false);
        living.put("birth", "2000-01-01");
        living.put("note", "Secret note");
        living.put("avatarUrl", "/api/photos/101");
        people.put("p1", living);
        
        // Deceased person
        Map<String, Object> deceased = new HashMap<>();
        deceased.put("id", "p2");
        deceased.put("name", "Deceased Person");
        deceased.put("gender", "female");
        deceased.put("clan", "清河堂");
        deceased.put("titleName", "太夫人");
        deceased.put("deceased", true);
        deceased.put("birth", "1900-01-01");
        deceased.put("death", "1980-01-01");
        deceased.put("note", "Public note");
        deceased.put("avatarUrl", "/api/photos/102");
        people.put("p2", deceased);
        
        publication.put("people", people);
        testData.put("publication", publication);
    }

    @Test
    void testRedaction_DatesLiving() {
        // Profile: Dates = LIVING, others = NONE
        String profile = "{\"dates\":\"LIVING\", \"note\":\"NONE\", \"photo\":\"NONE\"}";
        
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), profile, null));
        Map<String, Object> people = getPeople(redacted);
        
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertNull(p1.get("birth"), "Living person's birth should be redacted");
        assertEquals("Secret note", p1.get("note"), "Living person's note should be visible");
        
        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertEquals("1900-01-01", p2.get("birth"), "Deceased person's birth should be visible");
    }

    @Test
    void testRedaction_NoteAll() {
        // Profile: Note = ALL
        String profile = "{\"note\":\"ALL\"}";
        
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), profile, null));
        Map<String, Object> people = getPeople(redacted);
        
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertNull(p1.get("note"), "Living person's note should be redacted (ALL rule)");
        
        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertNull(p2.get("note"), "Deceased person's note should be redacted (ALL rule)");
    }

    @Test
    void testRedaction_PhotoLiving() {
        // Profile: Photo = LIVING
        String profile = "{\"photo\":\"LIVING\"}";
        
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), profile, null));
        Map<String, Object> people = getPeople(redacted);
        
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertNull(p1.get("avatarUrl"), "Living person's photo should be redacted");
        
        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertNotNull(p2.get("avatarUrl"), "Deceased person's photo should be visible");
    }

    @Test
    void testPhotoAccessRule() {
        assertFalse(viewProjector.canExposePhoto(null, false), "Default profile must hide living photos");
        assertTrue(viewProjector.canExposePhoto("{\"photo\":\"NONE\"}", false), "Explicit NONE should allow living photos");
        assertFalse(viewProjector.canExposePhoto("{\"hideLivingSensitive\":true}", false), "Legacy hideLivingSensitive=true should hide living photos");
        assertTrue(viewProjector.canExposePhoto("{\"hideLivingSensitive\":false}", false), "Legacy hideLivingSensitive=false should allow living photos");
        assertFalse(viewProjector.canExposePhoto("{\"photo\":\"LIVING\"}", false), "LIVING should hide living photos");
        assertFalse(viewProjector.canExposePhoto("{\"photo\":\"LIVING\"}", null), "Missing deceased flag should be treated as living");
        assertTrue(viewProjector.canExposePhoto("{\"photo\":\"LIVING\"}", true), "LIVING should allow deceased photos");
        assertFalse(viewProjector.canExposePhoto("{\"photo\":\"ALL\"}", true), "ALL should hide all photos");
    }

    @Test
    void testRedaction_DefaultProfile() {
        // Default is dates/note/photo/gender/clan/titleName LIVING, name NONE for VIEWER.
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), (String)null, null));
        Map<String, Object> people = getPeople(redacted);
        
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张三", p1.get("name"));
        assertNull(p1.get("gender"));
        assertNull(p1.get("clan"));
        assertNull(p1.get("titleName"));
        assertNull(p1.get("birth"));
        assertNull(p1.get("note"));
        assertNull(p1.get("avatarUrl"), "Default profile must hide living photos");
        
        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertNotNull(p2.get("birth"));
        assertNotNull(p2.get("note"));
        assertNotNull(p2.get("avatarUrl"), "Deceased photos stay visible under LIVING");
        assertEquals("female", p2.get("gender"));
        assertEquals("清河堂", p2.get("clan"));
        assertEquals("太夫人", p2.get("titleName"));
    }

    @Test
    void testRedaction_ShareDefaultMasksLivingNameAndHidesIdentityFields() {
        String profile = "{\"dates\":\"LIVING\",\"note\":\"LIVING\",\"photo\":\"LIVING\","
                + "\"name\":\"MASK\",\"gender\":\"LIVING\",\"clan\":\"LIVING\",\"titleName\":\"LIVING\",\"photoProxy\":true}";
        Map<String, Object> redacted = PayloadJson.legacyMap(
                viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), profile, "tok"));
        Map<String, Object> people = getPeople(redacted);

        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张*", p1.get("name"));
        assertNull(p1.get("gender"));
        assertNull(p1.get("clan"));
        assertNull(p1.get("titleName"));

        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertEquals("Deceased Person", p2.get("name"));
        assertEquals("female", p2.get("gender"));
    }

    @Test
    void shareSubjectWithoutProfileFallsBackToConservativeShareDefaults() {
        ShareSubject subject = new ShareSubject(1L, 1L, true, null);
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(
                PayloadJson.convert(testData, PublicationDetailResponse.class), subject, "tok"));
        Map<String, Object> people = getPeople(redacted);

        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张*", p1.get("name"));
        assertNull(p1.get("gender"));
        assertNull(p1.get("clan"));
        assertNull(p1.get("titleName"));
        assertNull(p1.get("birth"));
        assertNull(p1.get("note"));
        assertNull(p1.get("avatarUrl"));
        assertFalse(viewProjector.canExposePhoto(null, false));
    }

    @Test
    void testLegacyDefaultProfileTightensLivingPhoto() {
        String oldDefault = "{\"dates\":\"LIVING\",\"note\":\"LIVING\",\"photo\":\"NONE\",\"photoProxy\":true}";
        assertFalse(viewProjector.canExposePhoto(oldDefault, false));
        assertTrue(viewProjector.canExposePhoto(oldDefault, true));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getPeople(Map<String, Object> data) {
        return (Map<String, Object>) ((Map<String, Object>) data.get("publication")).get("people");
    }
}
