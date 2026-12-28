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

    /** 模拟作者写进 info 自由文本里的在世者信息，任何分享响应都不该带上它。 */
    private static final String INFO_LIVING_MARKER = "在世者张三现居上海 13800000000";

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

        // 族谱简介：全部是自由文本，作者很容易把在世者信息写进去（扩展键同理）。
        Map<String, Object> info = new HashMap<>();
        info.put("description", "本谱由" + INFO_LIVING_MARKER + "整理");
        info.put("revisionNotes", "二修说明：" + INFO_LIVING_MARKER);
        info.put("familyMotto", "敦亲睦族");
        info.put("ancestralOrigin", "清河");
        info.put("hallName", "清河堂");
        info.put("legacyOwnerNote", INFO_LIVING_MARKER);
        publication.put("info", info);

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
        // VIEWER 默认按人物字段脱敏，在世者姓名打码。
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(PayloadJson.convert(testData, PublicationDetailResponse.class), (String)null, null));
        Map<String, Object> people = getPeople(redacted);
        
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张*", p1.get("name"));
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
    void viewerDefaultMasksLivingNamesAndPreservesExplicitNone() {
        assertEquals("张*", viewProjector.projectName("张三", null));

        String legacyViewerDefault = "{\"dates\":\"LIVING\",\"note\":\"LIVING\",\"photo\":\"LIVING\","
                + "\"name\":\"NONE\",\"gender\":\"LIVING\",\"clan\":\"LIVING\","
                + "\"titleName\":\"LIVING\"}";
        assertEquals("张*", viewProjector.projectName("张三", legacyViewerDefault));

        String explicitNameVisibility = "{\"name\":\"NONE\",\"dates\":\"NONE\"}";
        assertEquals("张三", viewProjector.projectName("张三", explicitNameVisibility));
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

    @Test
    void shareDefaultStripsInfoFreeTextAndKeepsPersonRedaction() throws Exception {
        ShareSubject subject = new ShareSubject(1L, 1L, true, null);
        PublicationDetailResponse projected = viewProjector.projectRedacted(
                PayloadJson.convert(testData, PublicationDetailResponse.class), subject, "tok");

        // 整个分享响应的序列化结果里都不能出现 info 自由文本中的在世者信息。
        String json = new ObjectMapper().writeValueAsString(projected);
        assertFalse(json.contains(INFO_LIVING_MARKER), "公开分享响应不能包含 info 自由文本里的在世者信息");
        assertFalse(json.contains("13800000000"), "公开分享响应不能包含 info 自由文本里的联系方式");

        Map<String, Object> info = getInfo(PayloadJson.legacyMap(projected));
        assertNull(info.get("description"), "分享默认必须省略 description");
        assertNull(info.get("revisionNotes"), "分享默认必须省略 revisionNotes");
        assertNull(info.get("familyMotto"), "分享默认必须省略自由文本 familyMotto");
        assertNull(info.get("ancestralOrigin"), "分享默认必须省略自由文本 ancestralOrigin");
        assertNull(info.get("hallName"), "分享默认必须省略自由文本 hallName");
        assertNull(info.get("legacyOwnerNote"), "分享默认必须丢弃未知的历史扩展键");

        // 人物脱敏行为不变。
        Map<String, Object> people = getPeople(PayloadJson.legacyMap(projected));
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张*", p1.get("name"));
        assertNull(p1.get("gender"));
        assertNull(p1.get("clan"));
        assertNull(p1.get("titleName"));
        assertNull(p1.get("birth"));
        assertNull(p1.get("note"));
        assertNull(p1.get("avatarUrl"));
        Map<String, Object> p2 = (Map<String, Object>) people.get("p2");
        assertEquals("Deceased Person", p2.get("name"));
        assertEquals("female", p2.get("gender"));
        assertEquals("1900-01-01", p2.get("birth"));
    }

    @Test
    void storedShareProfileWithoutInfoTextStillStripsInfoFreeText() {
        // 本次改动之前创建的分享链接，库里存的 profile 没有 infoText 键，必须回落到分享默认（剥离）。
        String storedShareProfile = "{\"dates\":\"LIVING\",\"note\":\"LIVING\",\"photo\":\"LIVING\","
                + "\"name\":\"MASK\",\"gender\":\"LIVING\",\"clan\":\"LIVING\",\"titleName\":\"LIVING\",\"photoProxy\":true}";
        ShareSubject subject = new ShareSubject(1L, 1L, true, storedShareProfile);
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(
                PayloadJson.convert(testData, PublicationDetailResponse.class), subject, "tok"));

        Map<String, Object> info = getInfo(redacted);
        assertNull(info.get("description"));
        assertNull(info.get("revisionNotes"));
        assertNull(info.get("legacyOwnerNote"));

        Map<String, Object> people = getPeople(redacted);
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        assertEquals("张*", p1.get("name"));
    }

    @Test
    void collaboratorProfileKeepsInfoFreeText() {
        // 只读协作者（VIEWER）走 projectRedacted(fullData, profileJson, token)，默认配置 infoText=NONE。
        PublicationDetailResponse fullData = PayloadJson.convert(testData, PublicationDetailResponse.class);

        Map<String, Object> info = getInfo(PayloadJson.legacyMap(viewProjector.projectRedacted(fullData, (String) null, null)));
        assertEquals("本谱由" + INFO_LIVING_MARKER + "整理", info.get("description"), "协作视图不应被改动");
        assertEquals("二修说明：" + INFO_LIVING_MARKER, info.get("revisionNotes"));
        assertEquals("敦亲睦族", info.get("familyMotto"));
        assertEquals(INFO_LIVING_MARKER, info.get("legacyOwnerNote"));

        Map<String, Object> storedProfileInfo = getInfo(PayloadJson.legacyMap(
                viewProjector.projectRedacted(fullData, "{\"dates\":\"LIVING\",\"note\":\"LIVING\"}", null)));
        assertEquals("本谱由" + INFO_LIVING_MARKER + "整理", storedProfileInfo.get("description"));
    }

    @Test
    void shareProfileCanOptOutOfInfoStripping() {
        String profile = "{\"dates\":\"LIVING\",\"note\":\"LIVING\",\"photo\":\"LIVING\","
                + "\"name\":\"MASK\",\"gender\":\"LIVING\",\"clan\":\"LIVING\",\"titleName\":\"LIVING\","
                + "\"photoProxy\":true,\"infoText\":\"NONE\"}";
        Map<String, Object> redacted = PayloadJson.legacyMap(viewProjector.projectRedacted(
                PayloadJson.convert(testData, PublicationDetailResponse.class), profile, "tok"));
        assertEquals("本谱由" + INFO_LIVING_MARKER + "整理", getInfo(redacted).get("description"));
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getPeople(Map<String, Object> data) {
        return (Map<String, Object>) ((Map<String, Object>) data.get("publication")).get("people");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> getInfo(Map<String, Object> data) {
        return (Map<String, Object>) ((Map<String, Object>) data.get("publication")).get("info");
    }
}
