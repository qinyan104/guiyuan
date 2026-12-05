package com.genealogy.server.integration;

import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaimInvite;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonClaimInviteRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PersonClaimService;
import com.genealogy.server.service.RefreshTokenService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class TokenAndClaimConcurrencyIntegrationTest {

    @Autowired
    private RefreshTokenService refreshTokenService;

    @Autowired
    private PersonClaimService personClaimService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PublicationRepository publicationRepository;

    @Autowired
    private PersonRepository personRepository;

    @Autowired
    private PersonClaimInviteRepository inviteRepository;

    @Autowired
    private PersonClaimRepository claimRepository;

    @Test
    void concurrentRefreshTokenConsumptionAllowsOnlyOneWinner() throws Exception {
        User user = new User();
        user.setUsername("refresh_race_" + System.nanoTime());
        user.setPassword("encoded");
        user.setRole("USER");
        user = userRepository.save(user);

        String rawToken = refreshTokenService.createRefreshToken(user.getId());

        int threads = 4;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch startGate = new CountDownLatch(1);
        AtomicInteger winners = new AtomicInteger();
        List<Future<?>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                startGate.await();
                Optional<Long> consumed = refreshTokenService.consumeRefreshToken(rawToken);
                if (consumed.isPresent()) {
                    winners.incrementAndGet();
                }
                return null;
            }));
        }

        startGate.countDown();
        for (Future<?> f : futures) {
            f.get(10, TimeUnit.SECONDS);
        }
        pool.shutdown();

        assertThat(winners.get()).isEqualTo(1);
    }

    @Test
    void concurrentInviteRedemptionAllowsOnlyOneWinner() throws Exception {
        Publication pub = new Publication();
        pub.setUserId(1L);
        pub.setTitle("并发认领测试");
        pub = publicationRepository.save(pub);

        Person person = new Person();
        person.setPublicationId(pub.getId());
        person.setPersonId("p_claim_race");
        person.setName("并发人物");
        person = personRepository.save(person);

        String code = "RACE" + (System.nanoTime() % 100000);
        PersonClaimInvite invite = new PersonClaimInvite();
        invite.setPublicationId(pub.getId());
        invite.setPersonDbId(person.getId());
        invite.setCode(code);
        invite.setCreatedBy(1L);
        invite.setExpiresAt(LocalDateTime.now().plusDays(1));
        inviteRepository.save(invite);

        int threads = 4;
        List<Long> userIds = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            User u = new User();
            u.setUsername("claim_user_" + i + "_" + System.nanoTime());
            u.setPassword("encoded");
            u.setRole("USER");
            userIds.add(userRepository.save(u).getId());
        }

        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch startGate = new CountDownLatch(1);
        AtomicInteger winners = new AtomicInteger();
        List<Future<?>> futures = new ArrayList<>();

        for (int i = 0; i < threads; i++) {
            final Long uid = userIds.get(i);
            futures.add(pool.submit(() -> {
                startGate.await();
                try {
                    personClaimService.redeemInvite(code, uid);
                    winners.incrementAndGet();
                } catch (Exception ignored) {
                    // Expected for losing threads
                }
                return null;
            }));
        }

        startGate.countDown();
        for (Future<?> f : futures) {
            f.get(10, TimeUnit.SECONDS);
        }
        pool.shutdown();

        assertThat(winners.get()).isEqualTo(1);
        assertThat(claimRepository.findByPublicationIdAndPersonDbIdAndStatus(pub.getId(), person.getId(), "ACTIVE"))
                .isPresent();
    }
}
