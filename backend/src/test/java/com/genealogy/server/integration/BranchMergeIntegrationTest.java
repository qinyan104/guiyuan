package com.genealogy.server.integration;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.Photo;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.PhotoRepository;
import com.genealogy.server.service.PhotoService;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;

/**
 * 集成测试：验证分支合并引擎在真实数据库上的行为。
 * <p>
 * 覆盖两条关键路径：
 * 1. 全量合并 — mount point 指向分支族谱 → 所有人物/家庭/关系克隆到主谱
 * 2. 非法挂载点 — 非 mount point → BadRequestException
 */
@SpringBootTest
@ActiveProfiles("test")
class BranchMergeIntegrationTest {

    @Autowired
    private PublicationService publicationService;

    @Autowired
    private PersonRepository personRepository;

    @Autowired
    private FamilyRepository familyRepository;

    @Autowired
    private FamilyMemberRepository familyMemberRepository;

    @Autowired
    private PublicationRepository publicationRepository;

    @Autowired
    private PhotoRepository photoRepository;
    @Autowired private PhotoService photoService;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    private static final long USER_ID = 1L;
    private final UserSubject actor = new UserSubject(99L, "USER", "test-merger");

    @BeforeEach
    void permitAll() {
        // 让所有鉴权检查通过
        doAnswer(inv -> null)
                .when(authorizationService)
                .require(any(UserSubject.class), anyLong(), any(AccessPermission.class));
    }

    // ──────────────────────────────────────
    // 测试数据工厂
    // ──────────────────────────────────────

    /**
     * 构建带一个人的族谱数据。
     */
    private Map<String, Object> personData(String personId, String name, String gender) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");

        Map<String, Object> person = new LinkedHashMap<>();
        person.put("id", personId);
        person.put("name", name);
        person.put("gender", gender);
        person.put("deceased", false);
        person.put("birth", "1990");

        Map<String, Object> people = new LinkedHashMap<>();
        people.put(personId, person);
        data.put("people", people);
        data.put("families", Map.of());

        return data;
    }

    /**
     * 构建带两个人的族谱数据 + 一个家庭。
     */
    private Map<String, Object> branchData() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");

        Map<String, Object> person1 = new LinkedHashMap<>();
        person1.put("id", "branch-p1");
        person1.put("name", "分支张三");
        person1.put("gender", "male");
        person1.put("deceased", false);
        person1.put("birth", "1960");

        Map<String, Object> person2 = new LinkedHashMap<>();
        person2.put("id", "branch-p2");
        person2.put("name", "分支李四");
        person2.put("gender", "female");
        person2.put("deceased", false);
        person2.put("birth", "1965");

        Map<String, Object> people = new LinkedHashMap<>();
        people.put("branch-p1", person1);
        people.put("branch-p2", person2);
        data.put("people", people);

        Map<String, Object> family = new LinkedHashMap<>();
        family.put("id", "branch-f1");
        family.put("adults", List.of("branch-p1", "branch-p2"));
        family.put("children", List.of());
        Map<String, Object> families = new LinkedHashMap<>();
        families.put("branch-f1", family);
        data.put("families", families);

        return data;
    }

    /**
     * 构建带挂载点属性的族谱数据。
     */
    private Map<String, Object> masterDataWithMountPoint(long targetPubId, long targetRootPersonId) {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");

        Map<String, Object> mountPerson = new LinkedHashMap<>();
        mountPerson.put("id", "mount-p1");
        mountPerson.put("name", "分支张三");
        mountPerson.put("gender", "male");
        mountPerson.put("deceased", false);
        mountPerson.put("birth", "1950");
        mountPerson.put("isMountPoint", true);
        mountPerson.put("targetPublicationId", targetPubId);
        mountPerson.put("targetRootPersonId", targetRootPersonId);

        Map<String, Object> people = new LinkedHashMap<>();
        people.put("mount-p1", mountPerson);
        data.put("people", people);
        data.put("families", Map.of());

        return data;
    }

    private Person person(long publicationId, String id, String name) {
        Person person = new Person();
        person.setPublicationId(publicationId);
        person.setPersonId(id);
        person.setName(name);
        person.setGender("unknown");
        person.setIsMountPoint(false);
        return person;
    }

    private Family family(long publicationId, String id) {
        Family family = new Family();
        family.setPublicationId(publicationId);
        family.setFamilyId(id);
        return family;
    }

    private FamilyMember member(long familyId, long personId, String role, int sortOrder) {
        FamilyMember member = new FamilyMember();
        member.setFamilyDbId(familyId);
        member.setPersonDbId(personId);
        member.setRole(role);
        member.setSortOrder(sortOrder);
        return member;
    }

    // ──────────────────────────────────────
    // 测试用例
    // ──────────────────────────────────────

    /**
     * 【路径 1】全量合并：挂载点指向分支族谱 → 分支人物和家庭迁入主谱，挂载点清除。
     */
    @Test
    void fullMergeClonesPeopleAndFamiliesToMaster() {
        // 1. 创建分支族谱（两个人 + 一个家庭）
        long branchPubId = publicationService.createPublication(
                USER_ID, "分支族谱", "",
                PayloadJson.convert(branchData(), PublicationData.class), "{}", "{}");

        // 验证分支数据已写入
        List<Person> branchPeople = personRepository.findByPublicationId(branchPubId);
        assertThat(branchPeople).as("分支族谱应有 2 人").hasSize(2);
        long branchRootPersonId = branchPeople.stream()
                .filter(person -> "branch-p1".equals(person.getPersonId()))
                .findFirst()
                .orElseThrow()
                .getId();

        // 2. 创建主谱，挂载点指向分支
        long masterPubId = publicationService.createPublication(
                USER_ID, "主谱", "",
                PayloadJson.convert(masterDataWithMountPoint(branchPubId, branchRootPersonId), PublicationData.class), "{}", "{}");

        Person mountPoint = personRepository
                .findByPublicationIdAndPersonId(masterPubId, "mount-p1")
                .orElseThrow();
        assertThat(mountPoint.getIsMountPoint()).as("创建时应标记为挂载点").isTrue();
        assertThat(mountPoint.getTargetPublicationId()).as("应指向分支族谱").isEqualTo(branchPubId);
        assertThat(mountPoint.getTargetRootPersonId()).as("应指向分支根人物").isEqualTo(branchRootPersonId);

        // 3. 执行合并
        publicationService.mergeBranch(masterPubId, "mount-p1", actor);

        // 4. 验证主谱中已有分支人物（目标根人物并入原挂载点，非根人物克隆）
        List<Person> masterPeople = personRepository.findByPublicationId(masterPubId);
        assertThat(masterPeople).as("合并后主谱应有 2 人").hasSize(2);

        // 分支人物应该带有 merged_ 前缀的 personId
        assertThat(masterPeople)
                .extracting(Person::getPersonId)
                .contains("mount-p1", "merged_" + branchPubId + "_branch-p2")
                .doesNotContain("merged_" + branchPubId + "_branch-p1");

        // 验证人物姓名正确迁移
        String expectedId = "merged_" + branchPubId + "_branch-p2";
        Person mergedLi = masterPeople.stream()
                .filter(p -> expectedId.equals(p.getPersonId()))
                .findFirst().orElseThrow();
        assertThat(mergedLi.getName()).isEqualTo("分支李四");
        assertThat(mergedLi.getGender()).isEqualTo("female");
        assertThat(mergedLi.getBirth()).isEqualTo("1965");

        // 5. 验证家庭已迁移
        List<com.genealogy.server.model.Family> masterFamilies =
                familyRepository.findByPublicationId(masterPubId);
        assertThat(masterFamilies).as("合并后主谱应有 1 个家庭").hasSize(1);
        assertThat(masterFamilies.get(0).getFamilyId())
                .isEqualTo("merged_" + branchPubId + "_branch-f1");

        // 6. 验证家庭成员关系完整
        List<FamilyMember> members = familyMemberRepository
                .findByFamilyDbIdOrderBySortOrder(masterFamilies.get(0).getId());
        assertThat(members).as("家庭应有 2 个成员").hasSize(2);
        assertThat(members).extracting(FamilyMember::getRole)
                .containsExactlyInAnyOrder("adult", "adult");

        // 7. 验证挂载点已清除
        Person clearedMount = personRepository
                .findByPublicationIdAndPersonId(masterPubId, "mount-p1")
                .orElseThrow();
        assertThat(clearedMount.getIsMountPoint()).as("合并后挂载点应清除").isFalse();
        assertThat(clearedMount.getTargetPublicationId()).as("合并后目标应清空").isNull();
    }

    @Test
    void mergeSupportsDownstreamFamiliesOnBothSidesAndMergesRootProfileAndPhoto() {
        long branchPubId = publicationService.createPublication(USER_ID, "双方家庭支谱", "", PayloadJson.convert(branchData(), PublicationData.class), "{}", "{}");
        Person branchRoot = personRepository.findByPublicationIdAndPersonId(branchPubId, "branch-p1").orElseThrow();
        branchRoot.setBirth("1960-校订");
        branchRoot.setNote("支谱根资料");
        Photo photo = new Photo();
        photo.setPersonDbId(branchRoot.getId());
        photo.setMimeType("image/png");
        photo.setData(new byte[]{4, 5, 6});
        branchRoot.setPhotoId(photoRepository.save(photo).getId());
        personRepository.saveAndFlush(branchRoot);
        long masterPubId = publicationService.createPublication(USER_ID, "双方家庭总谱", "",
                PayloadJson.convert(masterDataWithMountPoint(branchPubId, branchRoot.getId()), PublicationData.class), "{}", "{}");
        Person mount = personRepository.findByPublicationIdAndPersonId(masterPubId, "mount-p1").orElseThrow();
        Family masterFamily = familyRepository.save(family(masterPubId, "master-existing"));
        familyMemberRepository.save(member(masterFamily.getId(), mount.getId(), "adult", 0));

        publicationService.mergeBranch(masterPubId, "mount-p1", actor);

        mount = personRepository.findById(mount.getId()).orElseThrow();
        assertThat(mount.getBirth()).isEqualTo("1960-校订");
        assertThat(mount.getNote()).isEqualTo("支谱根资料");
        assertThat(mount.getIsMountPoint()).isFalse();
        assertThat(mount.getPhotoId()).isNotNull().isNotEqualTo(branchRoot.getPhotoId());
        assertThat(photoService.readPhotoData(photoRepository.findById(mount.getPhotoId()).orElseThrow()))
                .containsExactly(4, 5, 6);
        assertThat(familyRepository.findByPublicationId(masterPubId)).hasSize(2);
        assertThat(familyMemberRepository.findByFamilyDbIdOrderBySortOrder(masterFamily.getId())).hasSize(1);
        Family clonedFamily = familyRepository.findByPublicationId(masterPubId).stream()
                .filter(f -> f.getFamilyId().startsWith("merged_")).findFirst().orElseThrow();
        assertThat(familyMemberRepository.findByFamilyDbIdOrderBySortOrder(clonedFamily.getId()))
                .extracting(FamilyMember::getPersonDbId).contains(mount.getId());
    }

    @Test
    void mergeRollsBackEverythingWhenAMemberMappingCannotBeResolved() {
        long branchPubId = publicationService.createPublication(USER_ID, "回滚支谱", "", PayloadJson.convert(branchData(), PublicationData.class), "{}", "{}");
        Person branchRoot = personRepository.findByPublicationIdAndPersonId(branchPubId, "branch-p1").orElseThrow();
        Family family = familyRepository.findByPublicationIdAndFamilyId(branchPubId, "branch-f1").orElseThrow();
        // 悬空成员引用：该 personDbId 在 persons 表中不存在，无法解析归属。
        FamilyMember dangling = member(family.getId(), 9_999_999L, "adult", 2);
        familyMemberRepository.saveAndFlush(dangling);
        long masterPubId = publicationService.createPublication(USER_ID, "回滚总谱", "",
                PayloadJson.convert(masterDataWithMountPoint(branchPubId, branchRoot.getId()), PublicationData.class), "{}", "{}");
        long beforeRevision = publicationRepository.findById(masterPubId).orElseThrow().getRevision();

        assertThatThrownBy(() -> publicationService.mergeBranch(masterPubId, "mount-p1", actor))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("成员");

        assertThat(personRepository.findByPublicationId(masterPubId)).hasSize(1);
        assertThat(familyRepository.findByPublicationId(masterPubId)).isEmpty();
        assertThat(photoRepository.findByPersonDbId(
                personRepository.findByPublicationIdAndPersonId(masterPubId, "mount-p1").orElseThrow().getId())).isEmpty();
        Person mount = personRepository.findByPublicationIdAndPersonId(masterPubId, "mount-p1").orElseThrow();
        assertThat(mount.getIsMountPoint()).isTrue();
        assertThat(mount.getTargetPublicationId()).isEqualTo(branchPubId);
        assertThat(publicationRepository.findById(masterPubId).orElseThrow().getRevision()).isEqualTo(beforeRevision);
    }

    @Test
    void mergeMovesSpouseWhoIsNotADescendantIntoMaster() {
        long branchPubId = publicationService.createPublication(USER_ID, "含配偶支谱", "", PayloadJson.convert(branchData(), PublicationData.class), "{}", "{}");
        Person branchRoot = personRepository.findByPublicationIdAndPersonId(branchPubId, "branch-p1").orElseThrow();
        Person spouse = personRepository.findByPublicationIdAndPersonId(branchPubId, "branch-p2").orElseThrow();
        long masterPubId = publicationService.createPublication(USER_ID, "配偶总谱", "",
                PayloadJson.convert(masterDataWithMountPoint(branchPubId, branchRoot.getId()), PublicationData.class), "{}", "{}");

        publicationService.mergeBranch(masterPubId, "mount-p1", actor);

        // 配偶不是根人物的后代，但属于家庭成年人，必须一起迁入且不能丢掉家庭关系。
        assertThat(personRepository.findByPublicationId(masterPubId))
                .extracting(Person::getName)
                .containsExactlyInAnyOrder("分支张三", "分支李四");
        Family mergedFamily = familyRepository.findByPublicationId(masterPubId).get(0);
        assertThat(familyMemberRepository.findByFamilyDbIdOrderBySortOrder(mergedFamily.getId())).hasSize(2);
    }

    /**
     * 【路径 2】非法挂载点：人物不是挂载点 → BadRequestException。
     */
    @Test
    void mergeRejectsNonMountPoint() {
        long masterPubId = publicationService.createPublication(
                USER_ID, "测试主谱", "",
                PayloadJson.convert(personData("p1", "普通人", "male"), PublicationData.class), "{}", "{}");

        assertThatThrownBy(() ->
                publicationService.mergeBranch(masterPubId, "p1", actor))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Invalid branch mount point");
    }

    /**
     * 【边界】不存在的 publication → NotFoundException。
     */
    @Test
    void mergeWithInvalidPubIdThrowsNotFound() {
        assertThatThrownBy(() ->
                publicationService.mergeBranch(99999L, "someone", actor))
                .isInstanceOf(NotFoundException.class);
    }
}
