package com.genealogy.server.integration;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;
import com.genealogy.server.dto.UpdatePersonRequest;

import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.repository.PublicationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.List;
import java.util.ArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 集成测试：验证并发编辑下的乐观锁行为。
 * 使用 H2 (MySQL 兼容模式) 模拟真实数据库，不走 mock。
 * <p>
 * 覆盖三条关键路径：
 * 1. 正常更新 — 版本号正确 → 成功，版本号递增
 * 2. 冲突检测 — 版本号过期 → ConflictException
 * 3. 数据完整性 — 更新后重新加载 → 数据正确持久化
 */
@SpringBootTest
@ActiveProfiles("test")
class PublicationConcurrencyIntegrationTest {

    @Autowired
    private PublicationService publicationService;
    @Autowired private PublicationRepository publicationRepository;
    @Autowired private PlatformTransactionManager transactionManager;

    /**
     * 仅 mock 鉴权服务，让所有操作通过权限检查。
     * PublicationService 内部不直接调 authorizationService（鉴权在 Controller 层），
     * 但 Spring 容器启动需要这个 bean。
     */
    @MockBean
    private PublicationAuthorizationService authorizationService;

    private static final long USER_ID = 1L;

    // ──────────────────────────────────────
    // 测试数据工厂
    // ──────────────────────────────────────

    /**
     * 构建最小可用的族谱数据：一个人 + 一个空家庭。
     */
    private Map<String, Object> minimalPublicationData() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");

        // people: 一个在世人物 "张三"
        Map<String, Object> people = new LinkedHashMap<>();
        Map<String, Object> person = new LinkedHashMap<>();
        person.put("id", "p1");
        person.put("name", "张三");
        person.put("gender", "male");
        person.put("deceased", false);
        person.put("birth", "1990");
        people.put("p1", person);
        data.put("people", people);

        // families: 一个空家庭（包含 p1 为根）
        Map<String, Object> families = new LinkedHashMap<>();
        Map<String, Object> family = new LinkedHashMap<>();
        family.put("id", "f1");
        family.put("adults", java.util.List.of("p1"));
        family.put("children", java.util.List.of());
        families.put("f1", family);
        data.put("families", families);

        return data;
    }

    /**
     * 修改人物姓名的族谱数据（用于更新测试）。
     */
    private Map<String, Object> renamedData(String newName) {
        Map<String, Object> data = minimalPublicationData();
        @SuppressWarnings("unchecked")
        Map<String, Object> people = (Map<String, Object>) data.get("people");
        @SuppressWarnings("unchecked")
        Map<String, Object> person = (Map<String, Object>) people.get("p1");
        person.put("name", newName);
        return data;
    }

    // ──────────────────────────────────────
    // 测试用例
    // ──────────────────────────────────────

    /**
     * 【路径 1】正常更新：用正确的 revision 保存 → 成功，版本号递增。
     */
    @Test
    void normalUpdateWithCorrectRevisionShouldSucceed() {
        // 创建
        long pubId = publicationService.createPublication(
                USER_ID, "并发测试族谱", "",
                PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");

        // 首次更新：revision 传 null（等同于客户端未携带版本号，后端视为 -1）
        // 创建后 revision 为 0（JPA 初始值），null 被转为 -1，不等于 0 → 冲突
        // 所以必须先 load 拿到真实 revision
        Map<String, Object> loaded = PayloadJson.legacyMap(publicationService.loadPublication(pubId));
        long revision = ((Number) loaded.get("revision")).longValue();

        var result = publicationService.updatePublication(
                pubId, revision, "并发测试族谱（已更新）", "",
                PayloadJson.convert(renamedData("张三丰"), PublicationData.class), "{}", "{}");

        assertThat(result).isNotNull();
        assertThat(result.newRevision())
                .as("版本号应该递增")
                .isEqualTo(revision + 1);
    }

    /**
     * 【路径 2】冲突检测：用过期 revision 保存 → ConflictException。
     *
     * 模拟场景：
     * - 用户 A 打开族谱，看到 revision=0
     * - 用户 B 先保存成功，revision 变成 1
     * - 用户 A 再保存，携带 revision=0 → 后端拒绝
     */
    @Test
    void staleRevisionShouldThrowConflictException() {
        long pubId = publicationService.createPublication(
                USER_ID, "冲突测试族谱", "",
                PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");

        // 模拟用户 A 拿到 revision
        long revisionA = ((Number) PayloadJson.legacyMap(publicationService.loadPublication(pubId))
                .get("revision")).longValue();

        // 模拟用户 B 先保存（用同一个 revision）
        publicationService.updatePublication(
                pubId, revisionA, "冲突测试族谱（B先保存）", "",
                PayloadJson.convert(renamedData("李四"), PublicationData.class), "{}", "{}");

        // 用户 A 再保存，用的还是旧 revision → 必须炸
        assertThatThrownBy(() -> publicationService.updatePublication(
                pubId, revisionA, "冲突测试族谱（A晚了）", "",
                PayloadJson.convert(renamedData("王五"), PublicationData.class), "{}", "{}"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("数据已过期");
    }

    /**
     * 【路径 3】数据完整性：更新后重新加载，验证数据正确写入数据库。
     */
    @Test
    void dataIntegrityAfterUpdate() {
        long pubId = publicationService.createPublication(
                USER_ID, "完整性测试", "",
                PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");

        long rev = ((Number) PayloadJson.legacyMap(publicationService.loadPublication(pubId))
                .get("revision")).longValue();

        // 更新人物名 + 标题
        publicationService.updatePublication(
                pubId, rev, "完整性测试（已修改）", "副标题测试",
                PayloadJson.convert(renamedData("赵六"), PublicationData.class), "{}", "{}");

        // 重新从数据库加载
        Map<String, Object> reloaded = PayloadJson.legacyMap(publicationService.loadPublication(pubId));

        // loadPublication 结构：{ id, revision, publication: { title, subtitle, people, ... }, settings }
        @SuppressWarnings("unchecked")
        Map<String, Object> pubBlock = (Map<String, Object>) reloaded.get("publication");

        assertThat(pubBlock.get("title"))
                .as("标题应该被更新")
                .isEqualTo("完整性测试（已修改）");

        assertThat(pubBlock.get("subtitle"))
                .as("副标题应该被更新")
                .isEqualTo("副标题测试");

        @SuppressWarnings("unchecked")
        Map<String, Object> people = (Map<String, Object>) pubBlock.get("people");

        assertThat(people).isNotNull().containsKey("p1");

        @SuppressWarnings("unchecked")
        Map<String, Object> person = (Map<String, Object>) people.get("p1");
        assertThat(person.get("name"))
                .as("人物姓名应该被更新为赵六")
                .isEqualTo("赵六");
    }

    /**
     * 【边界】请求一个不存在的 publication → NotFoundException。
     */
    @Test
    void simultaneousPersonOnlySavesHaveOneWinnerAndNoPartialOverwrite() throws Exception {
        long pubId = publicationService.createPublication(
                USER_ID, "并发人物更新", "", PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");
        long revision = publicationService.getPublicationRevision(pubId);
        CountDownLatch snapshotsLoaded = new CountDownLatch(2);
        var executor = Executors.newFixedThreadPool(2);
        List<Future<PublicationService.SaveResult>> saves = new ArrayList<>();
        try {
            for (String name : List.of("并发甲", "并发乙")) {
                saves.add(executor.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                    publicationRepository.findById(pubId).orElseThrow();
                    snapshotsLoaded.countDown();
                    try {
                        if (!snapshotsLoaded.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("并发测试等待超时");
                    } catch (InterruptedException e) {
                        Thread.currentThread().interrupt();
                        throw new IllegalStateException(e);
                    }
                    return publicationService.updatePublication(
                            pubId, revision, "并发人物更新", "", PayloadJson.convert(renamedData(name), PublicationData.class), "{}", "{}");
                })));
            }
            int succeeded = 0;
            int conflicted = 0;
            for (var save : saves) {
                try {
                    assertThat(save.get(30, TimeUnit.SECONDS).newRevision()).isEqualTo(revision + 1);
                    succeeded++;
                } catch (ExecutionException e) {
                    assertThat(e.getCause()).isInstanceOfAny(ConflictException.class,
                            org.springframework.orm.ObjectOptimisticLockingFailureException.class);
                    conflicted++;
                }
            }
            assertThat(succeeded).isEqualTo(1);
            assertThat(conflicted).isEqualTo(1);
            assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(revision + 1);
        } finally {
            executor.shutdownNow();
        }
    }

    @Test
    void personOnlySaveAdvancesRevisionAndRejectsStaleSnapshot() {
        long pubId = publicationService.createPublication(
                USER_ID, "人物更新", "", PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");
        long revision = publicationService.getPublicationRevision(pubId);

        var result = publicationService.updatePublication(
                pubId, revision, "人物更新", "", PayloadJson.convert(renamedData("第一次修改"), PublicationData.class), "{}", "{}");

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(result.newRevision());
        assertThatThrownBy(() -> publicationService.updatePublication(
                pubId, revision, "人物更新", "", PayloadJson.convert(renamedData("过期覆盖"), PublicationData.class), "{}", "{}"))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void familyOnlySaveAdvancesRevision() {
        long pubId = publicationService.createPublication(
                USER_ID, "家庭更新", "", PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");
        long revision = publicationService.getPublicationRevision(pubId);
        Map<String, Object> data = minimalPublicationData();
        data.put("families", Map.of());

        var result = publicationService.updatePublication(
                pubId, revision, "家庭更新", "", PayloadJson.convert(data, PublicationData.class), "{}", "{}");

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(result.newRevision());
    }

    @Test
    void personPatchReturnsPersistedRevisionAndCanBeSavedAgain() {
        long pubId = publicationService.createPublication(
                USER_ID, "人物补丁", "", PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");
        long revision = publicationService.getPublicationRevision(pubId);

        var result = publicationService.updatePerson(pubId, revision, "p1", PayloadJson.convert(Map.of("name", "已修改"), UpdatePersonRequest.class));

        assertThat(result.newRevision()).isEqualTo(revision + 1);
        assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(result.newRevision());
        var next = publicationService.updatePerson(pubId, result.newRevision(), "p1", PayloadJson.convert(Map.of("name", "再次修改"), UpdatePersonRequest.class));
        assertThat(next.newRevision()).isEqualTo(result.newRevision() + 1);
    }

    @Test
    void metadataSaveReturnsPersistedRevision() {
        long pubId = publicationService.createPublication(
                USER_ID, "元数据更新", "", PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}");
        long revision = publicationService.getPublicationRevision(pubId);

        long result = publicationService.updatePublicationMetadata(pubId, revision, "新标题", "", "{}");

        assertThat(result).isEqualTo(revision + 1);
        assertThat(publicationService.getPublicationRevision(pubId)).isEqualTo(result);
    }

    @Test
    void updateNonExistentPublicationShouldThrowNotFound() {
        assertThatThrownBy(() -> publicationService.updatePublication(
                99999L, 0L, "不存在", "",
                PayloadJson.convert(minimalPublicationData(), PublicationData.class), "{}", "{}"))
                .isInstanceOf(NotFoundException.class);
    }
}
