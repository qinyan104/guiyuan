package com.genealogy.server.integration;

import com.genealogy.server.model.Person;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.service.PublicationService;
import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.types.PublicationData;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A3: Person 的 rowVersion 必须是真正的 JPA {@code @Version}。
 * <p>
 * 旧实现只是普通列 + {@code @PreUpdate} 内存自增：两条「读整行 → 改一个字段 → 整行 save」
 * 的写路径（如本人自助改名 vs 审批修改申请）并发时，后提交者按旧值整行写回，
 * 双方都成功、前一方的改动静默丢失。加 {@code @Version} 后后提交者必须收到乐观锁冲突。
 */
@SpringBootTest
@ActiveProfiles("test")
class PersonOptimisticLockIntegrationTest {

    private static final long USER_ID = 1L;

    @Autowired
    private PublicationService publicationService;
    @Autowired
    private PersonRepository personRepository;
    @Autowired
    private PlatformTransactionManager transactionManager;

    private long createPublication() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("focusFamilyId", "");
        data.put("people", new LinkedHashMap<>(Map.of(
                "p1", new LinkedHashMap<>(Map.of("id", "p1", "name", "张三", "gender", "male", "deceased", false)))));
        data.put("families", new LinkedHashMap<>(Map.of(
                "f1", new LinkedHashMap<>(Map.of("id", "f1", "adults", List.of("p1"), "children", List.of())))));
        return publicationService.createPublication(USER_ID, "乐观锁回归", "",
                PayloadJson.convert(data, PublicationData.class), "{}", "{}");
    }

    @Test
    void staleFullRowSaveIsRejectedInsteadOfSilentlyOverwriting() throws Exception {
        long pubId = createPublication();

        CountDownLatch bothLoaded = new CountDownLatch(2);
        CountDownLatch firstCommitted = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<String> first = executor.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                Person person = personRepository.findByPublicationIdAndPersonId(pubId, "p1").orElseThrow();
                bothLoaded.countDown();
                await(bothLoaded);
                person.setName("张三（先改）");
                return "first";
            }));
            Future<String> second = executor.submit(() -> new TransactionTemplate(transactionManager).execute(status -> {
                Person person = personRepository.findByPublicationIdAndPersonId(pubId, "p1").orElseThrow();
                bothLoaded.countDown();
                await(bothLoaded);
                await(firstCommitted);
                person.setName("张三（后改）");
                personRepository.saveAndFlush(person);
                return "second";
            }));

            assertThat(bothLoaded.await(30, TimeUnit.SECONDS)).as("两个事务都已读到同一版本").isTrue();
            assertThat(first.get(30, TimeUnit.SECONDS)).isEqualTo("first");
            // 先提交者已完成；此时才释放第二个事务，保证它拿着过期版本去写。
            firstCommitted.countDown();

            Throwable failure = null;
            try {
                second.get(30, TimeUnit.SECONDS);
            } catch (ExecutionException e) {
                failure = e.getCause();
            }
            assertThat(failure)
                    .as("陈旧整行保存必须被乐观锁拒绝，而不是静默覆盖")
                    .isInstanceOf(ObjectOptimisticLockingFailureException.class);

            Person reloaded = personRepository.findByPublicationIdAndPersonId(pubId, "p1").orElseThrow();
            assertThat(reloaded.getName()).as("后提交者的旧值不得覆盖先提交者").isEqualTo("张三（先改）");
            assertThat(reloaded.getRowVersion()).as("只有先提交者推进了行版本").isEqualTo(1L);
        } finally {
            executor.shutdownNow();
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(30, TimeUnit.SECONDS)) {
                throw new IllegalStateException("等待并发栅栏超时");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    @Test
    void newPersonStartsAtVersionZeroAndIncrementsOnRealUpdate() {
        long pubId = createPublication();
        Person person = personRepository.findByPublicationIdAndPersonId(pubId, "p1").orElseThrow();
        assertThat(person.getRowVersion()).isZero();

        person.setNote("第一次修改");
        personRepository.saveAndFlush(person);

        assertThat(personRepository.findByPublicationIdAndPersonId(pubId, "p1").orElseThrow().getRowVersion())
                .isEqualTo(1L);
    }
}
