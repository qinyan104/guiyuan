package com.genealogy.server.integration;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;

import com.genealogy.server.dto.PublicationPatchRequest;
import com.genealogy.server.dto.UpdatePersonRequest;
import com.genealogy.server.exception.PersonVersionConflictException;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.model.Photo;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 集成测试：增量保存（PUT /publications/{id}/patch）。
 *
 * <p>与整份保存相比，增量保存必须做到：
 * 1. 只改补丁里出现的实体，未出现的人物/家庭保持数据库原样；
 * 2. 删除列表生效，并且不会因为残留引用而被校验拒绝；
 * 3. 版本号仍然做乐观锁校验；
 * 4. settings/info 传 null 表示不修改。
 */
@SpringBootTest
@ActiveProfiles("test")
class PublicationPatchIntegrationTest {

    @Autowired
    private PublicationService publicationService;
    @Autowired
    private PublicationRepository publicationRepository;
    @Autowired
    private PersonRepository personRepository;
    @Autowired
    private PhotoRepository photoRepository;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    private static final long USER_ID = 1L;

    // ──────────────────────────────────────
    // 测试数据工厂
    // ──────────────────────────────────────

    private com.genealogy.server.types.Person person(String id, String name, String gender) {
        return com.genealogy.server.types.Person.builder().id(id).name(name).gender(gender).deceased(false).build();
    }

    private com.genealogy.server.types.FamilyUnit family(String id, List<String> adults, List<String> children) {
        return new com.genealogy.server.types.FamilyUnit(id, adults, children, null);
    }

    /** 两人一家：p1 为父，p2 为母。 */
    private Map<String, Object> twoPersonPublicationData() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "f1");
        Map<String, Object> people = new LinkedHashMap<>();
        people.put("p1", person("p1", "张三", "male"));
        people.put("p2", person("p2", "李氏", "female"));
        data.put("people", people);
        Map<String, Object> families = new LinkedHashMap<>();
        families.put("f1", family("f1", List.of("p1", "p2"), List.of()));
        data.put("families", families);
        return data;
    }

    private long createTwoPersonPublication() {
        return publicationService.createPublication(
                USER_ID, "增量保存测试族谱", "", PayloadJson.convert(twoPersonPublicationData(), PublicationData.class), "{\"zoom\":1.5}", "{}");
    }

    private long revisionOf(long publicationId) {
        return publicationService.getPublicationRevision(publicationId);
    }

    private PublicationPatchRequest patch(long revision) {
        PublicationPatchRequest patch = new PublicationPatchRequest();
        patch.setRevision(revision);
        return patch;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> documentOf(long publicationId) {
        Map<String, Object> loaded = PayloadJson.legacyMap(publicationService.loadPublication(publicationId));
        return (Map<String, Object>) loaded.get("publication");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> peopleOf(Map<String, Object> document) {
        return (Map<String, Object>) document.get("people");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> familiesOf(Map<String, Object> document) {
        return (Map<String, Object>) document.get("families");
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> personIn(Map<String, Object> document, String personId) {
        return (Map<String, Object>) peopleOf(document).get(personId);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> familyIn(Map<String, Object> document, String familyId) {
        return (Map<String, Object>) familiesOf(document).get(familyId);
    }

    // ──────────────────────────────────────
    // 用例
    // ──────────────────────────────────────

    @Test
    void patchOnlyTouchesEntitiesInThePayload() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest patch = patch(revision);
        var changed = person("p2", "李氏（改）", "female");
        patch.setPeople(Map.of("p2", changed));

        PublicationService.SaveResult result =
                publicationService.patchPublication(publicationId, patch, null, null);

        assertThat(result.newRevision()).isEqualTo(revision + 1);

        Map<String, Object> document = documentOf(publicationId);
        assertThat(personIn(document, "p2")).containsEntry("name", "李氏（改）");
        assertThat(personIn(document, "p1")).containsEntry("name", "张三");
        assertThat(familyIn(document, "f1")).containsEntry("id", "f1");
        assertThat(peopleOf(document)).hasSize(2);
    }

    @Test
    void personSaveAcrossRenameDoesNotPermitAStaleFamilyPatch() {
        long id = createTwoPersonPublication();
        long base = revisionOf(id);
        var bio = new UpdatePersonRequest();
        bio.setExpectedPersonVersion(personRepository.findByPublicationIdAndPersonId(id, "p1").orElseThrow().getRowVersion());
        bio.setNote("小传");
        publicationService.updatePublicationMetadata(id, base, "新谱名", "", "{}");
        var saved = publicationService.updatePerson(id, null, "p1", bio);
        assertThat(saved.newRevision()).isEqualTo(base + 2);

        var familyEdit = patch(base);
        familyEdit.setPeople(Map.of("p3", person("p3", "孩子", "male")));
        familyEdit.setFamilies(Map.of("f1", family("f1", List.of("p1", "p2"), List.of("p3"))));
        assertThatThrownBy(() -> publicationService.patchPublication(id, familyEdit, null, null))
                .isInstanceOf(ConflictException.class);
        assertThat(publicationRepository.findById(id).orElseThrow().getTitle()).isEqualTo("新谱名");
        var current = documentOf(id);
        assertThat(personIn(current, "p1")).containsEntry("note", "小传");
        assertThat(peopleOf(current)).doesNotContainKey("p3");
        assertThat(revisionOf(id)).isEqualTo(saved.newRevision());
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void restoredPersonRejectsDelayedProfileSaveFromBeforeDeletion(boolean fullSave) {
        long id = createTwoPersonPublication();
        var first = new UpdatePersonRequest();
        first.setExpectedPersonVersion(0L);
        first.setNote("删除前的资料");
        publicationService.updatePerson(id, null, "p2", first);
        var delayed = new UpdatePersonRequest();
        delayed.setExpectedPersonVersion(personRepository.findByPublicationIdAndPersonId(id, "p2").orElseThrow().getRowVersion());
        delayed.setName("旧窗口的输入");
        var deletion = patch(revisionOf(id));
        deletion.setDeletedPersonIds(List.of("p2"));
        publicationService.patchPublication(id, deletion, null, null);
        PublicationService.SaveResult saved;
        if (fullSave) {
            saved = publicationService.updatePublication(id, revisionOf(id), null, null,
                    PayloadJson.convert(twoPersonPublicationData(), PublicationData.class), "{}", "{}");
        } else {
            var restore = patch(revisionOf(id));
            restore.setPeople(Map.of("p2", person("p2", "李氏", "female")));
            saved = publicationService.patchPublication(id, restore, null, null);
        }
        long restoredVersion = saved.personVersions().get("p2");
        assertThat(restoredVersion).isGreaterThan(delayed.getExpectedPersonVersion());

        assertThatThrownBy(() -> publicationService.updatePerson(id, null, "p2", delayed))
                .isInstanceOf(PersonVersionConflictException.class);
        assertThat(personIn(documentOf(id), "p2")).containsEntry("name", "李氏");
        assertThat(revisionOf(id)).isEqualTo(saved.newRevision());
        var fresh = new UpdatePersonRequest();
        fresh.setExpectedPersonVersion(restoredVersion);
        fresh.setNote("恢复后正常编辑");
        assertThat(publicationService.updatePerson(id, null, "p2", fresh).personVersion()).isEqualTo(restoredVersion + 1);
    }

    @Test
    void patchAddsPersonAndFamilyMembership() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest patch = patch(revision);
        patch.setPeople(Map.of("p3", person("p3", "张小明", "male")));
        patch.setFamilies(Map.of("f1", family("f1", List.of("p1", "p2"), List.of("p3"))));

        publicationService.patchPublication(publicationId, patch, null, null);

        Map<String, Object> document = documentOf(publicationId);
        assertThat(peopleOf(document)).containsKey("p3");
        assertThat(personIn(document, "p3")).containsEntry("name", "张小明");
        assertThat(familyIn(document, "f1")).containsEntry("children", List.of("p3"));
    }

    @Test
    void patchDeletesPersonAndPrunesFamilyMembership() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        // 只带删除列表：家庭里残留的引用应当被自动剔除，而不是让校验失败
        PublicationPatchRequest patch = patch(revision);
        patch.setDeletedPersonIds(List.of("p2"));

        publicationService.patchPublication(publicationId, patch, null, null);

        Map<String, Object> document = documentOf(publicationId);
        assertThat(peopleOf(document)).doesNotContainKey("p2");
        assertThat(familyIn(document, "f1")).containsEntry("adults", List.of("p1"));
    }

    @Test
    void patchDeletesFamily() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest patch = patch(revision);
        patch.setDeletedFamilyIds(List.of("f1"));

        publicationService.patchPublication(publicationId, patch, null, null);

        assertThat(familiesOf(documentOf(publicationId))).doesNotContainKey("f1");
    }

    @Test
    void patchRejectsStaleRevision() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest patch = patch(revision - 1);
        patch.setPeople(Map.of("p1", person("p1", "张三（改）", "male")));

        assertThatThrownBy(() -> publicationService.patchPublication(publicationId, patch, null, null))
                .isInstanceOf(ConflictException.class);

        assertThat(personIn(documentOf(publicationId), "p1")).containsEntry("name", "张三");
    }

    @Test
    void patchWithoutSettingsKeepsStoredSettings() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest patch = patch(revision);
        patch.setPeople(Map.of("p1", person("p1", "张三（改）", "male")));

        publicationService.patchPublication(publicationId, patch, null, null);

        @SuppressWarnings("unchecked")
        Map<String, Object> settings = (Map<String, Object>) PayloadJson.legacyMap(publicationService.loadPublication(publicationId)).get("settings");
        assertThat(settings).containsEntry("zoom", 1.5);
    }

    @Test
    void patchValidatesTheMergedDocumentNotJustThePayload() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        // 补丁本身自洽，但与库中既有的 f1 合并后违反了「同一家庭不能既是父母又是子女」
        PublicationPatchRequest patch = patch(revision);
        patch.setFamilies(Map.of("f1", family("f1", List.of("p3"), List.of("p3"))));
        patch.setPeople(Map.of("p3", person("p3", "张小明", "male")));

        assertThatThrownBy(() -> publicationService.patchPublication(publicationId, patch, null, null))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void patchKeepsRevisionInStep() {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);

        PublicationPatchRequest first = patch(revision);
        first.setPeople(Map.of("p1", person("p1", "张三一", "male")));
        long afterFirst = publicationService.patchPublication(publicationId, first, null, null).newRevision();

        PublicationPatchRequest second = patch(afterFirst);
        second.setPeople(Map.of("p1", person("p1", "张三二", "male")));
        long afterSecond = publicationService.patchPublication(publicationId, second, null, null).newRevision();

        assertThat(afterFirst).isEqualTo(revision + 1);
        assertThat(afterSecond).isEqualTo(revision + 2);
        assertThat(personIn(documentOf(publicationId), "p1")).containsEntry("name", "张三二");
        assertThat(revisionOf(publicationId)).isEqualTo(afterSecond);
    }

    @Test
    void nonObjectFamilyUpsertsAreIgnoredIncludingFederatedEntries() throws Exception {
        long publicationId = createTwoPersonPublication();
        long revision = revisionOf(publicationId);
        var before = documentOf(publicationId);
        var request = new ObjectMapper().readValue("""
                {"revision":%d,"families":{"f1":[],"ignored":true,"branch_9_f1":42}}
                """.formatted(revision), PublicationPatchRequest.class);

        var result = publicationService.patchPublication(publicationId, request, null, null);

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(documentOf(publicationId)).isEqualTo(before);
    }

    @Test
    void personReplacementPreservesOmittedAvatarAndClearsExplicitNull() throws Exception {
        long publicationId = createTwoPersonPublication();
        var person = personRepository.findByPublicationIdAndPersonId(publicationId, "p1").orElseThrow();
        Photo photo = new Photo();
        photo.setPersonDbId(person.getId());
        photo.setData(new byte[]{1, 2, 3});
        photo = photoRepository.save(photo);
        person.setPhotoId(photo.getId());
        person.setNote("实体替换时应清空");
        personRepository.save(person);
        ObjectMapper mapper = new ObjectMapper();
        var omitted = mapper.readValue("""
                {"revision":%d,"people":{"p1":{"name":"更名"}}}
                """.formatted(revisionOf(publicationId)), PublicationPatchRequest.class);
        var first = publicationService.patchPublication(publicationId, omitted, null, null);
        var afterOmission = personRepository.findByPublicationIdAndPersonId(publicationId, "p1").orElseThrow();
        assertThat(afterOmission.getPhotoId()).isEqualTo(photo.getId());
        assertThat(afterOmission.getNote()).isNull();

        var explicitNull = mapper.readValue("""
                {"revision":%d,"people":{"p1":{"name":"更名","avatarUrl":null}}}
                """.formatted(first.newRevision()), PublicationPatchRequest.class);
        publicationService.patchPublication(publicationId, explicitNull, null, null);
        var afterNull = personRepository.findByPublicationIdAndPersonId(publicationId, "p1").orElseThrow();
        assertThat(afterNull.getPhotoId()).isNull();
    }

    @Test
    void patchOnMissingPublicationFails() {
        PublicationPatchRequest patch = patch(0);
        patch.setPeople(Map.of("p1", person("p1", "张三", "male")));

        assertThatThrownBy(() -> publicationService.patchPublication(999_999L, patch, null, null))
                .isInstanceOf(com.genealogy.server.exception.NotFoundException.class);
        assertThat(publicationRepository.findById(999_999L)).isEmpty();
    }
}
