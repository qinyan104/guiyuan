package com.genealogy.server.gedcom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.MountPointTarget;
import com.genealogy.server.types.Person;
import com.genealogy.server.types.PublicationData;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * GEDCOM 往返字段保真守卫。
 *
 * 这些字段在 GEDCOM 5.5 里没有标准位置，历史实现直接不导出，导致
 * 「导出 → 再导入」静默丢失。用 GEDCOM 允许的 `_` 前缀自定义标签承载，
 * 第三方软件会忽略它们，本系统自身 100% 保真。
 */
class GedcomFieldFidelityTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final GedcomExporter exporter = new GedcomExporter();
    private final GedcomParser parser = new GedcomParser();
    private final PublicationService publications = mock(PublicationService.class);
    private final PersonRepository repository = mock(PersonRepository.class);
    private final GedcomImportService imports = new GedcomImportService(publications, mapper, repository);

    /** 归源专有字段必须原样往返；跨实例挂载与本地私有照片地址不得通过 GEDCOM 传递。 */
    @Test
    void proprietaryFieldsSurviveRoundTripWithoutLocalMountOrPhotoReferences() throws Exception {
        Person original = new Person("p1", "张三", "male",
                null, "2020", 1898, 2020, null, null, true,
                "45", "字伯常", "清河堂", "备注一行", "支系始祖", true, 7L, 9L, null)
                .toBuilder()
                .avatarUrl("/api/photos/42")
                .mountPointTarget(new MountPointTarget(7L, 9L))
                .build();

        Person actual = roundTrip(original);

        assertEquals("45", actual.age(), "age 丢失");
        assertEquals("支系始祖", actual.highlightRole(), "highlightRole 丢失");
        assertNull(actual.isMountPoint(), "isMountPoint 不应通过 GEDCOM 导入");
        assertNull(actual.mountPointTarget(), "mountPointTarget 不应通过 GEDCOM 导入");
        assertNull(actual.targetPublicationId(), "targetPublicationId 不应通过 GEDCOM 导入");
        assertNull(actual.targetRootPersonId(), "targetRootPersonId 不应通过 GEDCOM 导入");
        assertNull(actual.avatarUrl(), "本地私有照片路径不应通过 GEDCOM 导入");
    }

    /** 只有年份、没有日期字符串时，不能把年份伪造成 birth。 */
    @Test
    void yearOnlyBirthIsNotFabricatedIntoBirthDate() throws Exception {
        Person original = new Person("p1", "李四", "male",
                null, null, 1898, null, null, null, true,
                null, null, null, "卒年备注", null, null, null, null, null);

        Person actual = roundTrip(original);

        assertNull(actual.birth(), "birth 被伪造成年份字符串");
        assertEquals(1898, actual.birthYear());
    }

    /** 有日期字符串且带结构化年份时，两者都要保住。 */
    @Test
    void structuredYearSurvivesUnparseableDate() throws Exception {
        Person original = new Person("p1", "王五", "male",
                "光绪戊戌", null, 1898, null, "农历", null, true,
                null, null, null, "卒年备注", null, null, null, null, null);

        Person actual = roundTrip(original);

        assertEquals("光绪戊戌", actual.birth());
        assertEquals(1898, actual.birthYear(), "结构化年份被 DateTextParser 覆盖成 null");
        assertEquals("农历", actual.birthCalendar());
    }

    /** 显式在世状态与死亡日期并存时，往返保留显式状态。 */
    @Test
    void deathDateNormalizesDeceasedFlag() throws Exception {
        Person original = new Person("p1", "赵六", "female",
                "1900", "2020", 1900, 2020, null, null, false,
                null, null, null, null, null, null, null, null, null);

        Person actual = roundTrip(original);

        assertEquals("2020", actual.death(), "去世日期丢失");
        assertFalse(actual.deceased(), "显式在世状态不应被死亡日期反转");
    }

    /** 只有去世年份时也保留显式在世状态，且不能伪造 death 字符串。 */
    @Test
    void deathYearOnlyNormalizesDeceasedWithoutFabricatingDeath() throws Exception {
        Person original = new Person("p1", "李四", "male",
                null, null, null, 2020, null, null, false,
                null, null, null, null, null, null, null, null, null);

        Person actual = roundTrip(original);

        assertNull(actual.death());
        assertEquals(2020, actual.deathYear());
        assertFalse(actual.deceased());
    }

    /** 显式在世状态优先于兼容用的 DEAT 日期，避免往返改坏合法数据。 */
    @Test
    void explicitLivingStatusSurvivesDeathDateRoundTrip() throws Exception {
        Person original = new Person("p1", "赵六", "female",
                "1900", "2020", 1900, null, null, null, false,
                null, null, null, null, null, null, null, null, null);

        Person actual = roundTrip(original);

        assertEquals("2020", actual.death());
        assertFalse(actual.deceased());
    }

    /** 第三方 GEDCOM 的 DEAT 语义必须保持：DEAT 出现即已故。 */
    @Test
    void thirdPartyDeathRecordStillImpliesDeceased() throws Exception {
        String gedcom = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 钱七
                1 SEX M
                1 DEAT
                2 DATE 1900
                0 TRLR
                """;
        var parsed = parser.parse(new ByteArrayInputStream(gedcom.getBytes(StandardCharsets.UTF_8)));
        Person actual = imports.convertToPublicationData(parsed).people().get("p1");
        assertTrue(actual.deceased());
        assertEquals("1900", actual.death());
    }

    /** 地点与家庭备注无法入库，必须显式警告而不是静默丢弃。 */
    @Test
    void droppedPlacesAndFamilyNotesAreReported() throws Exception {
        String gedcom = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME 孙八
                1 SEX M
                1 BIRT
                2 DATE 1900
                2 PLAC 徽州府
                1 DEAT
                2 DATE 1980
                2 PLAC 杭州府
                0 @F1@ FAM
                1 HUSB @I1@
                1 NOTE 家族注
                0 TRLR
                """;
        when(publications.createPublication(anyLong(), anyString(), anyString(), any(), anyString(), anyString()))
                .thenReturn(41L);
        var result = imports.importAsNewPublication(
                new ByteArrayInputStream(gedcom.getBytes(StandardCharsets.UTF_8)), 1L);

        assertTrue(result.warnings().stream().anyMatch(w -> w.contains("地点")),
                "生卒地未被警告: " + result.warnings());
        assertTrue(result.warnings().stream().anyMatch(w -> w.contains("家庭备注")),
                "家庭备注未被警告: " + result.warnings());
    }

    /** GEDCOM 的 NAME 清理（去斜杠、折叠空白）不能改写原名。 */
    @Test
    void nameWithSlashOrExtraSpacesSurvives() throws Exception {
        Person original = new Person("p1", "Zhang /San/  Feng", "male",
                null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null);

        assertEquals("Zhang /San/  Feng", roundTrip(original).name());
    }

    @Test
    void nameNewlineAndTrailingSpaceSurvive() throws Exception {
        Person original = new Person("p1", "张\n三 ", "male",
                null, null, null, null, null, null, false,
                null, null, null, null, null, null, null, null, null);

        assertEquals("张\n三 ", roundTrip(original).name());
        Person withAtSigns = original.toBuilder().name("A@@B/ C").build();
        assertEquals("A@@B/ C", roundTrip(withAtSigns).name());
    }

    private Person roundTrip(Person original) throws Exception {
        Map<String, Person> people = new LinkedHashMap<>();
        people.put(original.id(), original);
        PublicationData data = new PublicationData("测试谱", "", "", people, Map.of(), null, null, null);

        ByteArrayOutputStream output = new ByteArrayOutputStream();
        exporter.export(data, output);
        String gedcom = output.toString(StandardCharsets.UTF_8);

        var parsed = parser.parse(new ByteArrayInputStream(output.toByteArray()));
        assertEquals(1, parsed.persons().size(), "导出结果无法被自己解析:\n" + gedcom);
        return imports.convertToPublicationData(parsed).people().values().iterator().next();
    }
}
