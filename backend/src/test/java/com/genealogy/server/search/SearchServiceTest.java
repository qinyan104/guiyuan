package com.genealogy.server.search;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PublicationViewProjector;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SearchServiceTest {

    private PublicationRepository publicationRepository;
    private PersonRepository personRepository;
    private UserRepository userRepository;
    private PublicationAccessRepository accessRepository;
    private SearchService searchService;

    @BeforeEach
    void setUp() {
        publicationRepository = mock(PublicationRepository.class);
        personRepository = mock(PersonRepository.class);
        userRepository = mock(UserRepository.class);
        accessRepository = mock(PublicationAccessRepository.class);
        searchService = new SearchService(
                publicationRepository,
                personRepository,
                userRepository,
                accessRepository,
                new PublicationViewProjector(new ObjectMapper())
        );
    }

    @Test
    void viewerWithNameMaskOrHideDoesNotReceiveLivingPersonHits() {
        User viewer = new User();
        viewer.setId(20L);
        viewer.setUsername("viewer1");
        viewer.setRole("USER");

        Publication pub = new Publication();
        pub.setId(100L);
        pub.setUserId(10L);
        pub.setTitle("张氏家谱");

        PublicationAccess access = new PublicationAccess();
        access.setPublicationId(100L);
        access.setUserId(20L);
        access.setRole("VIEWER");
        access.setRedactionProfile("{\"name\":\"MASK\",\"dates\":\"LIVING\"}");

        Person living = new Person();
        living.setPublicationId(100L);
        living.setPersonId("p-living");
        living.setName("张建国");
        living.setDeceased(false);

        Person deceased = new Person();
        deceased.setPublicationId(100L);
        deceased.setPersonId("p-deceased");
        deceased.setName("张大明");
        deceased.setDeceased(true);

        when(userRepository.findByUsername("viewer1")).thenReturn(Optional.of(viewer));
        when(publicationRepository.findAccessibleByUserId(20L)).thenReturn(List.of(pub));
        when(accessRepository.findByUserId(20L)).thenReturn(List.of(access));
        when(personRepository.searchByNameInPublications(eq(List.of(100L)), eq("张"), any(Pageable.class)))
                .thenReturn(List.of(living, deceased));

        SearchResult result = searchService.search("张", "viewer1");

        assertThat(result.getPersons())
                .extracting(SearchResult.PersonHit::getPersonId, SearchResult.PersonHit::getName)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("p-deceased", "张大明"));
    }

    @Test
    void ownerReceivesLivingPersonHitsEvenWhenAccessRecordsExist() {
        User owner = new User();
        owner.setId(10L);
        owner.setUsername("owner1");
        owner.setRole("USER");

        Publication pub = new Publication();
        pub.setId(100L);
        pub.setUserId(10L);
        pub.setTitle("张氏家谱");

        Person living = new Person();
        living.setPublicationId(100L);
        living.setPersonId("p-living");
        living.setName("张建国");
        living.setDeceased(false);

        when(userRepository.findByUsername("owner1")).thenReturn(Optional.of(owner));
        when(publicationRepository.findAccessibleByUserId(10L)).thenReturn(List.of(pub));
        when(accessRepository.findByUserId(10L)).thenReturn(List.of());
        when(personRepository.searchByNameInPublications(eq(List.of(100L)), eq("张"), any(Pageable.class)))
                .thenReturn(List.of(living));

        SearchResult result = searchService.search("张", "owner1");

        assertThat(result.getPersons())
                .extracting(SearchResult.PersonHit::getPersonId, SearchResult.PersonHit::getName)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("p-living", "张建国"));
    }

    @Test
    void handlesMissingUserBlankQueryPublicationTitleAndWildcardEscaping() {
        when(userRepository.findByUsername("missing")).thenReturn(Optional.empty());
        SearchResult missingRes = searchService.search("张", "missing");
        assertThat(missingRes.getPublications()).isEmpty();
        assertThat(missingRes.getPersons()).isEmpty();

        User admin = new User();
        admin.setId(1L);
        admin.setUsername("root");
        admin.setRole("SUPER_ADMIN");
        Publication pub = new Publication();
        pub.setId(5L);
        pub.setUserId(99L);
        pub.setTitle("100%_!张氏家谱");
        pub.setSubtitle("卷一");

        when(userRepository.findByUsername("root")).thenReturn(Optional.of(admin));
        when(publicationRepository.findAccessibleByUserId(1L)).thenReturn(List.of(pub));

        SearchResult blankRes = searchService.search("   ", "root");
        assertThat(blankRes.getPublications()).isEmpty();
        assertThat(blankRes.getPersons()).isEmpty();

        Person p = new Person();
        p.setPublicationId(5L);
        p.setPersonId("p1");
        p.setName("100%_!张建国");
        p.setDeceased(false);
        when(personRepository.searchByNameInPublications(eq(List.of(5L)), eq("100!%!_!!"), any(Pageable.class)))
                .thenReturn(List.of(p));

        SearchResult matched = searchService.search(" 100%_! ", "root");
        assertThat(matched.getPublications()).hasSize(1);
        assertThat(matched.getPublications().get(0).getTitle()).isEqualTo("100%_!张氏家谱");
        assertThat(matched.getPersons()).hasSize(1);
        assertThat(matched.getPersons().get(0).getPublicationTitle()).isEqualTo("100%_!张氏家谱");
    }

    @Test
    void capsPersonHitsAtFifty() {
        User owner = new User();
        owner.setId(10L);
        owner.setUsername("owner2");
        owner.setRole("USER");
        Publication pub = new Publication();
        pub.setId(100L);
        pub.setUserId(10L);
        pub.setTitle("张氏家谱");

        List<Person> many = java.util.stream.IntStream.range(0, 60).mapToObj(i -> {
            Person p = new Person();
            p.setPublicationId(100L);
            p.setPersonId("p" + i);
            p.setName("张" + i);
            p.setDeceased(false);
            return p;
        }).toList();

        when(userRepository.findByUsername("owner2")).thenReturn(Optional.of(owner));
        when(publicationRepository.findAccessibleByUserId(10L)).thenReturn(List.of(pub));
        when(accessRepository.findByUserId(10L)).thenReturn(List.of());
        when(personRepository.searchByNameInPublications(eq(List.of(100L)), eq("张"), any(Pageable.class)))
                .thenReturn(many);

        SearchResult result = searchService.search("张", "owner2");
        assertThat(result.getPersons()).hasSize(50);
    }
}
