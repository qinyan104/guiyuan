package com.genealogy.server.integration;

import com.genealogy.server.dto.ConsistencyReport;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.service.ConsistencyService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ConsistencyServiceIntegrationTest {

    @Autowired
    private ConsistencyService consistencyService;

    @Autowired
    private PublicationRepository publicationRepository;

    @Autowired
    private PersonRepository personRepository;

    @Test
    void runCheckWithPublicationIdIsolatesIssuesAcrossPublications() {
        Publication pub1 = new Publication();
        pub1.setUserId(1L);
        pub1.setTitle("谱系一");
        pub1 = publicationRepository.save(pub1);

        Publication pub2 = new Publication();
        pub2.setUserId(2L);
        pub2.setTitle("谱系二");
        pub2 = publicationRepository.save(pub2);

        Person p1 = new Person();
        p1.setPublicationId(pub1.getId());
        p1.setPersonId("p1_orphan");
        p1.setName("谱一孤儿");
        personRepository.save(p1);

        Person p2 = new Person();
        p2.setPublicationId(pub2.getId());
        p2.setPersonId("p2_orphan");
        p2.setName("谱二孤儿");
        personRepository.save(p2);

        ConsistencyReport report = consistencyService.runCheck(pub1.getId());
        assertThat(report.getIssues())
                .extracting(issue -> issue.personId)
                .contains("p1_orphan")
                .doesNotContain("p2_orphan");
    }
}
