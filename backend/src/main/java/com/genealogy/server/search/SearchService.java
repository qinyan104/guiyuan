package com.genealogy.server.search;

import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.service.PublicationViewProjector;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class SearchService {

    private static final int MAX_PERSON_HITS = 50;

    private final PublicationRepository publicationRepository;
    private final PersonRepository personRepository;
    private final UserRepository userRepository;
    private final PublicationAccessRepository accessRepository;
    private final PublicationViewProjector viewProjector;

    public SearchService(PublicationRepository publicationRepository,
                         PersonRepository personRepository,
                         UserRepository userRepository,
                         PublicationAccessRepository accessRepository,
                         PublicationViewProjector viewProjector) {
        this.publicationRepository = publicationRepository;
        this.personRepository = personRepository;
        this.userRepository = userRepository;
        this.accessRepository = accessRepository;
        this.viewProjector = viewProjector;
    }

    public SearchResult search(String query, String username) {
        // Find user
        User user = userRepository.findByUsername(username).orElse(null);
        if (user == null) {
            return new SearchResult(List.of(), List.of());
        }

        // Get all publications accessible to this user
        List<Publication> userPubs = publicationRepository.findAccessibleByUserId(user.getId());

        List<SearchResult.PublicationHit> pubHits = new ArrayList<>();
        List<SearchResult.PersonHit> personHits = new ArrayList<>();
        if (query == null || query.isBlank()) {
            return new SearchResult(pubHits, personHits);
        }
        String trimmedQuery = query.trim();
        String lowerQuery = trimmedQuery.toLowerCase();

        // Collect all accessible publication IDs
        List<Long> pubIds = userPubs.stream().map(Publication::getId).toList();

        // Match publication titles in memory (small list)
        Map<Long, Publication> pubMap = new HashMap<>();
        for (Publication pub : userPubs) {
            pubMap.put(pub.getId(), pub);
            if (pub.getTitle() != null && pub.getTitle().toLowerCase().contains(lowerQuery)) {
                pubHits.add(new SearchResult.PublicationHit(
                        pub.getId(), pub.getTitle(), pub.getSubtitle()));
            }
        }

        // Search persons via a single database query instead of N queries
        if (!pubIds.isEmpty()) {
            boolean isSuperAdmin = "SUPER_ADMIN".equals(user.getRole());
            Map<Long, PublicationAccess> accessByPubId = new HashMap<>();
            if (!isSuperAdmin) {
                for (PublicationAccess access : accessRepository.findByUserId(user.getId())) {
                    accessByPubId.put(access.getPublicationId(), access);
                }
            }

            String escapedQuery = escapeLikeWildcards(trimmedQuery);
            List<Person> matchedPersons = personRepository.searchByNameInPublications(
                    pubIds, escapedQuery, org.springframework.data.domain.PageRequest.of(0, MAX_PERSON_HITS * 2));
            for (Person person : matchedPersons) {
                if (personHits.size() >= MAX_PERSON_HITS) {
                    break;
                }
                Publication pub = pubMap.get(person.getPublicationId());
                if (!isSuperAdmin && pub != null && !user.getId().equals(pub.getUserId())) {
                    PublicationAccess access = accessByPubId.get(person.getPublicationId());
                    if (access != null && "VIEWER".equals(access.getRole())
                            && viewProjector.isNameRedacted(access.getRedactionProfile(), person.getDeceased())) {
                        // 对 VIEWER 脱敏的姓名不允许通过搜索侧信道枚举或回显原文
                        continue;
                    }
                }
                String pubTitle = pub != null && pub.getTitle() != null ? pub.getTitle() : "";
                personHits.add(new SearchResult.PersonHit(
                        person.getPersonId(), person.getName() != null ? person.getName() : "", person.getPublicationId(), pubTitle));
            }
        }

        return new SearchResult(pubHits, personHits);
    }

    private String escapeLikeWildcards(String query) {
        return query.replace("!", "!!").replace("%", "!%").replace("_", "!_");
    }
}
