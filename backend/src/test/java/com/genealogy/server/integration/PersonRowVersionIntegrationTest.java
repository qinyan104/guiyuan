package com.genealogy.server.integration;

import com.genealogy.server.dto.UpdatePersonRequest;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.PersonVersionConflictException;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 人物行级乐观锁的并发集成测试（H2 / MySQL 兼容模式，不走 mock 数据层）。
 * <p>
 * 关键契约：
 * 1. 两位远亲同时改不同人物 → 都成功，不因整谱 revision 被推进而报 409；
 * 2. 两位用户同时改同一人物 → 后提交者收到人物版本冲突，且响应带最新人物版本；
 * 3. 不传 expectedPersonVersion 的老调用方仍走整谱 revision 语义。
 */
@SpringBootTest
@ActiveProfiles("test")
class PersonRowVersionIntegrationTest {

    private static final long USER_ID = 1L;

    @Autowired
    private PublicationService publicationService;
    @Autowired
    private PublicationRepository publicationRepository;
    @Autowired
    private PersonRepository personRepository;
    @Autowired
    private PlatformTransactionManager transactionManager;

    @MockBean
    private PublicationAuthorizationService authorizationService;

    /** 两个毫无关系的远亲：p1 与 p2 各自单独成家，没有共享的家庭结构。 */
    private Map<String, Object> twoStrangersData() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");
        data.put("people", new LinkedHashMap<>(Map.of(
                "p1", new LinkedHashMap<>(Map.of("id", "p1", "name", "张三", "gender", "male", "deceased", false)),
                "p2", new LinkedHashMap<>(Map.of("id", "p2", "name", "李四", "gender", "male", "deceased", false)))));
        data.put("families", new LinkedHashMap<>(Map.of(
                "f1", new LinkedHashMap<>(Map.of("id", "f1", "adults", List.of("p1"), "children", List.of())),
                "f2", new LinkedHashMap<>(Map.of("id", "f2", "adults", List.of("p2"), "children", List.of())))));
        return data;
    }

    private long createPublication(String title) {
        return publicationService.createPublication(USER_ID, title, "",
                PayloadJson.convert(twoStrangersData(), PublicationData.class), "{}", "{}");
    }

    private long personVersion(long pubId, String personId) {
        return personRepository.findByPublicationIdAndPersonId(pubId, personId)
                .orElseThrow()
                .getRowVersion();
    }

    private UpdatePersonRequest renameRequest(String name, Long expectedPersonVersion) {
        UpdatePersonRequest request = new UpdatePersonRequest();
        request.setName(name);
        request.setExpectedPersonVersion(expectedPersonVersion);
        return request;
    }

    @Test
    void farRelativesEditingDifferentPeopleBothSucceed() throws Exception {
        long pubId = createPublication("远亲并发编辑");
        long revisionBefore = publicationService.getPublicationRevision(pubId);
        long p1Version = personVersion(pubId, "p1");
        long p2Version = personVersion(pubId, "p2");

        CountDownLatch started = new CountDownLatch(2);
        var executor = Executors.newFixedThreadPool(2);
        List<Future<PublicationService.SaveResult>> saves = new ArrayList<>();
        try {
            for (var edit : List.of(Map.entry("p1", "张三（甲改）"), Map.entry("p2", "李四（乙改）"))) {
                saves.add(executor.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                    started.countDown();
                    await(started);
                    return publicationService.updatePerson(pubId, null, edit.getKey(),
                            renameRequest(edit.getValue(), "p1".equals(edit.getKey()) ? p1Version : p2Version));
                })));
            }

            for (var save : saves) {
                assertThat(save.get(30, TimeUnit.SECONDS)).isNotNull();
            }
        } finally {
            executor.shutdownNow();
        }

        Map<String, Object> reloaded = PayloadJson.legacyMap(publicationService.loadPublication(pubId));
        assertThat(reloaded.get("revision"))
                .as("两次保存都应推进整谱修订号，供 ETag / 缓存感知")
                .isEqualTo(revisionBefore + 2);
        assertThat(personVersion(pubId, "p1")).as("p1 自己的行版本递增").isEqualTo(p1Version + 1);
        assertThat(personVersion(pubId, "p2")).as("p2 自己的行版本递增").isEqualTo(p2Version + 1);

        @SuppressWarnings("unchecked")
        Map<String, Object> people = (Map<String, Object>) ((Map<String, Object>) reloaded.get("publication")).get("people");
        assertThat(((Map<?, ?>) people.get("p1")).get("name")).isEqualTo("张三（甲改）");
        assertThat(((Map<?, ?>) people.get("p2")).get("name")).isEqualTo("李四（乙改）");
    }

    @Test
    void samePersonConcurrentEditsProducePersonVersionConflict() throws Exception {
        long pubId = createPublication("同人物并发编辑");
        long version = personVersion(pubId, "p1");

        CountDownLatch started = new CountDownLatch(2);
        var executor = Executors.newFixedThreadPool(2);
        List<Future<PublicationService.SaveResult>> saves = new ArrayList<>();
        try {
            for (String name : List.of("张三（甲改）", "张三（乙改）")) {
                saves.add(executor.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                    started.countDown();
                    await(started);
                    return publicationService.updatePerson(pubId, null, "p1", renameRequest(name, version));
                })));
            }

            int succeeded = 0;
            List<Throwable> conflicts = new ArrayList<>();
            for (var save : saves) {
                try {
                    assertThat(save.get(30, TimeUnit.SECONDS)).isNotNull();
                    succeeded++;
                } catch (ExecutionException e) {
                    conflicts.add(e.getCause());
                }
            }

            assertThat(succeeded).as("同一人物只能有一个赢家").isEqualTo(1);
            assertThat(conflicts).hasSize(1);
            assertThat(conflicts.get(0))
                    .isInstanceOf(PersonVersionConflictException.class)
                    .hasMessageContaining("该人物已被他人修改");

            PersonVersionConflictException conflict = (PersonVersionConflictException) conflicts.get(0);
            assertThat(conflict.latestPerson())
                    .containsKey("personVersion")
                    .containsKey("personId")
                    .containsKey("person");
            assertThat(((Number) conflict.latestPerson().get("personVersion")).longValue())
                    .as("冲突响应应带最新人物行版本，指导前端刷新单个人物")
                    .isGreaterThan(version);
        } finally {
            executor.shutdownNow();
        }

        assertThat(personVersion(pubId, "p1")).isEqualTo(version + 1);
    }

    @Test
    void stalePersonVersionIsRejectedWithoutTouchingOtherPeople() {
        long pubId = createPublication("过期人物版本");
        long current = personVersion(pubId, "p1");
        publicationService.updatePerson(pubId, null, "p1", renameRequest("张三（先改）", current));

        assertThatThrownBy(() -> publicationService.updatePerson(pubId, null, "p1", renameRequest("张三（后改）", current)))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("该人物已被他人修改");

        assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(1L);
        assertThat(personVersion(pubId, "p2")).as("未涉及的人物版本不变").isEqualTo(0L);
    }

    @Test
    void legacyCallersWithoutPersonVersionStillUsePublicationRevision() {
        long pubId = createPublication("旧调用方");
        long revision = publicationService.getPublicationRevision(pubId);

        UpdatePersonRequest legacy = renameRequest("张三（旧接口）", null);
        legacy.setExpectedRevision(revision);
        var result = publicationService.updatePerson(pubId, revision, "p1", legacy);

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(result.personVersion()).isEqualTo(1L);

        UpdatePersonRequest stale = renameRequest("张三（旧接口 2）", null);
        stale.setExpectedRevision(revision);
        assertThatThrownBy(() -> publicationService.updatePerson(pubId, revision, "p1", stale))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("数据已过期");
    }

    @Test
    void patchSaveReturnsLatestPersonVersionsSoFollowUpAtomicEditDoesNotSelfConflict() {
        long pubId = createPublication("补丁后单人保存");
        long revision = publicationService.getPublicationRevision(pubId);
        long versionBefore = personVersion(pubId, "p1");

        com.genealogy.server.dto.PublicationPatchRequest patch =
                new com.genealogy.server.dto.PublicationPatchRequest();
        patch.setRevision(revision);
        // 只提交 p1：走增量通道，但 p1 的 row_version 会被 @PreUpdate 递增
        patch.setPeople(Map.of("p1", com.genealogy.server.types.Person.builder()
                .id("p1").name("张三（补丁改）").gender("male").deceased(false).build()));

        var result = publicationService.patchPublication(pubId, patch, null, null);

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(result.personVersions())
                .as("增量保存只回传补丁里的人物，不侵蚀其他人的令牌")
                .containsOnlyKeys("p1");
        long returned = result.personVersions().get("p1");
        assertThat(returned).isEqualTo(versionBefore + 1);
        assertThat(personVersion(pubId, "p1")).isEqualTo(returned);

        // 用响应里的版本继续单人编辑：不能与自己上一次保存冲突
        var single = publicationService.updatePerson(pubId, null, "p1",
                renameRequest("张三（补丁后单人改）", returned));
        assertThat(single.personVersion()).isEqualTo(returned + 1);
    }

    @Test
    void fullSaveReturnsLatestPersonVersionsSoFollowUpAtomicEditDoesNotSelfConflict() {
        long pubId = createPublication("全量后单人保存");
        long revision = publicationService.getPublicationRevision(pubId);
        long versionBefore = personVersion(pubId, "p1");

        Map<String, Object> document = twoStrangersData();
        @SuppressWarnings("unchecked")
        Map<String, Object> people = (Map<String, Object>) document.get("people");
        @SuppressWarnings("unchecked")
        Map<String, Object> p1 = (Map<String, Object>) people.get("p1");
        p1.put("name", "张三（全量改）");

        var result = publicationService.updatePublication(pubId, revision, null, null,
                PayloadJson.convert(document, PublicationData.class), "{}", null);

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(result.personVersions())
                .as("整份保存回传文档里每个人物的当前版本，前端可直接刷新令牌表")
                .containsOnlyKeys("p1", "p2");
        assertThat(result.personVersions().get("p2"))
                .as("未改动的人物版本保持原值")
                .isEqualTo(personVersion(pubId, "p2"));

        long returned = result.personVersions().get("p1");
        assertThat(returned)
                .as("整份保存回传的是落库后的真实版本，必须比前端手上的旧令牌新")
                .isGreaterThan(versionBefore);
        assertThat(personVersion(pubId, "p1")).isEqualTo(returned);

        var single = publicationService.updatePerson(pubId, null, "p1",
                renameRequest("张三（全量后单人改）", returned));
        assertThat(single.personVersion()).isEqualTo(returned + 1);
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("并发测试等待超时");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
