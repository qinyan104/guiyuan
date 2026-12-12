package com.genealogy.server.integration;

import com.genealogy.server.types.PayloadJson;
import com.genealogy.server.dto.UpdatePersonRequest;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.gedcom.GedcomParser;
import com.genealogy.server.gedcom.GedcomRecord;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.DataValidationService;
import com.genealogy.server.service.PersonClaimService;
import com.genealogy.server.service.PersonDiffService;
import com.genealogy.server.service.PublicationPersonWriter;
import com.genealogy.server.service.PublicationService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
class SilentFailureRegressionIntegrationTest {

    @Autowired
    private PersonClaimService personClaimService;

    @Autowired
    private PersonClaimRepository claimRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PublicationRepository publicationRepository;

    @Autowired
    private PersonRepository personRepository;

    @Autowired
    private FamilyRepository familyRepository;

    @Autowired
    private FamilyMemberRepository familyMemberRepository;

    @Autowired
    private PublicationPersonWriter publicationPersonWriter;

    @Autowired
    private PublicationService publicationService;

    @Autowired
    private PersonDiffService personDiffService;

    private User createUser(String prefix) {
        User u = new User();
        u.setUsername(prefix + "_" + System.nanoTime());
        u.setPassword("encoded");
        u.setRole("USER");
        return userRepository.save(u);
    }

    private Publication createPublication(Long ownerId) {
        Publication pub = new Publication();
        pub.setTitle("Regression Pub " + System.nanoTime());
        pub.setUserId(ownerId);
        pub.setFocusFamilyId("f1");
        pub.setRevision(1L);
        return publicationRepository.save(pub);
    }

    @Test
    void concurrentApproveClaimAllowsOnlyOneActiveClaim() throws Exception {
        User owner = createUser("r_adm");
        User u1 = createUser("r_u1");
        User u2 = createUser("r_u2");
        Publication pub = createPublication(owner.getId());

        Person p = new Person();
        p.setPublicationId(pub.getId());
        p.setPersonId("p1");
        p.setName("张三");
        p = personRepository.save(p);

        PersonClaim c1 = new PersonClaim();
        c1.setPublicationId(pub.getId());
        c1.setPersonDbId(p.getId());
        c1.setUserId(u1.getId());
        c1.setStatus("PENDING");
        c1 = claimRepository.save(c1);

        PersonClaim c2 = new PersonClaim();
        c2.setPublicationId(pub.getId());
        c2.setPersonDbId(p.getId());
        c2.setUserId(u2.getId());
        c2.setStatus("PENDING");
        c2 = claimRepository.save(c2);

        Long c1Id = c1.getId();
        Long c2Id = c2.getId();
        Long pubId = pub.getId();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch gate = new CountDownLatch(1);
        AtomicInteger succeeded = new AtomicInteger();
        List<Future<?>> futures = List.of(
                pool.submit(() -> {
                    gate.await();
                    try {
                        personClaimService.approveClaim(pubId, c1Id, owner.getId());
                        succeeded.incrementAndGet();
                    } catch (Exception ignored) {
                    }
                    return null;
                }),
                pool.submit(() -> {
                    gate.await();
                    try {
                        personClaimService.approveClaim(pubId, c2Id, owner.getId());
                        succeeded.incrementAndGet();
                    } catch (Exception ignored) {
                    }
                    return null;
                })
        );
        gate.countDown();
        for (Future<?> f : futures) {
            f.get(10, TimeUnit.SECONDS);
        }
        pool.shutdownNow();

        long activeCount = claimRepository.findByPublicationId(pubId).stream()
                .filter(c -> "ACTIVE".equals(c.getStatus()))
                .count();
        assertThat(succeeded.get()).isEqualTo(1);
        assertThat(activeCount).isEqualTo(1);
    }

    @Test
    void numericFamilyMemberIdIsPersistedInsteadOfSilentlyDropped() {
        User owner = createUser("r_writer");
        Publication pub = createPublication(owner.getId());

        Map<String, Object> people = new LinkedHashMap<>();
        people.put("123", Map.of("name", "数字ID成员", "gender", "male"));

        Map<String, Object> families = new LinkedHashMap<>();
        families.put("f1", Map.of(
                "adults", List.of(123),
                "children", List.of()
        ));

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("people", people);
        payload.put("families", families);

        publicationPersonWriter.savePersonsAndFamilies(pub.getId(), com.genealogy.server.types.PublicationData.fromMap(payload), List.of(), List.of(), true);

        List<Family> savedFamilies = familyRepository.findByPublicationId(pub.getId());
        assertThat(savedFamilies).hasSize(1);
        List<FamilyMember> members = familyMemberRepository.findByFamilyDbIdOrderBySortOrder(savedFamilies.get(0).getId());
        assertThat(members).hasSize(1);
    }

    @Test
    void stringBirthYearParsesOrRejectsInsteadOfWipingToNull() {
        User owner = createUser("r_upd");
        Publication pub = createPublication(owner.getId());

        Person p = new Person();
        p.setPublicationId(pub.getId());
        p.setPersonId("p1");
        p.setName("李四");
        p.setBirth("1990");
        p.setBirthYear(1990);
        personRepository.save(p);

        publicationService.updatePerson(pub.getId(), 1L, "p1", PayloadJson.convert(Map.of("birthYear", "1991"), UpdatePersonRequest.class));
        Person updated = personRepository.findByPublicationIdAndPersonId(pub.getId(), "p1").orElseThrow();
        assertThat(updated.getBirthYear()).isEqualTo(1991);

        // 非法数字在 DTO 反序列化边界拒绝，HTTP 400 契约由控制器测试覆盖。
        assertThatThrownBy(() -> PayloadJson.convert(Map.of("birthYear", "bad"), UpdatePersonRequest.class))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void circularAncestryBeyond200NodesIsDetected() {
        Map<String, List<String>> childToParents = new LinkedHashMap<>();
        for (int i = 0; i < 205; i++) {
            String cur = "p" + i;
            String parent = "p" + ((i + 1) % 205);
            childToParents.put(cur, List.of(parent));
        }
        assertThatThrownBy(() -> DataValidationService.checkCircularAncestryMultiParent(childToParents))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void oversizedSinglePersonDiffPreservesSummaryInsteadOfEmptyArray() {
        Person existing = new Person();
        existing.setPersonId("p1");
        existing.setName("王五");
        existing.setNote("旧备注");

        String hugeNote = "字".repeat(600);
        Map<String, com.genealogy.server.types.Person> incoming = Map.of("p1",
                com.genealogy.server.types.Person.builder().name("王五").note(hugeNote).build());

        String diff = personDiffService.computePersonDiff(incoming, Map.of("p1", existing));
        assertThat(diff).isNotEqualTo("[]");
        assertThat(diff).contains("p1");
        assertThat(diff.length()).isLessThanOrEqualTo(500);
    }

    @Test
    void gedcomDuplicateIdAndPrematureTrlrEmitWarnings() throws Exception {
        String gedcom = """
                0 HEAD
                1 CHAR UTF-8
                0 @I1@ INDI
                1 NAME First /Person/
                0 @I1@ INDI
                1 NAME Second /Person/
                0 TRLR
                0 @I2@ INDI
                1 NAME After /Trlr/
                """;
        GedcomRecord.ParseResult parsed = new GedcomParser()
                .parse(new ByteArrayInputStream(gedcom.getBytes(StandardCharsets.UTF_8)));

        assertThat(parsed.warnings()).anyMatch(w -> w.contains("重复人物 ID") && w.contains("I1"));
        assertThat(parsed.warnings()).anyMatch(w -> w.contains("0 TRLR 之后"));
    }

    @Test
    void updatePersonRejectsInvalidFieldTypesInsteadOfClassCast500() {
        User owner = createUser("r_type");
        Publication pub = createPublication(owner.getId());

        Person p = new Person();
        p.setPublicationId(pub.getId());
        p.setPersonId("p1");
        p.setName("类型测试");
        personRepository.save(p);

        assertThatThrownBy(() -> PayloadJson.convert(Map.of("name", Map.of()), UpdatePersonRequest.class))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> PayloadJson.convert(Map.of("deceased", "yes"), UpdatePersonRequest.class))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> publicationService.updatePerson(pub.getId(), 1L, "p1", PayloadJson.convert(Map.of("birthCalendar", "invalid"), UpdatePersonRequest.class)))
                .isInstanceOf(BadRequestException.class);
    }
}
