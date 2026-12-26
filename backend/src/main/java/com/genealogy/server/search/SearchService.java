package com.genealogy.server.search;

import com.genealogy.server.model.Person;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

@Service
public class SearchService {

    private static final int MAX_PERSON_HITS = 50;

    private final PublicationRepository publicationRepository;
    private final PersonRepository personRepository;
    private final UserRepository userRepository;

    public SearchService(PublicationRepository publicationRepository,
                         PersonRepository personRepository,
                         UserRepository userRepository) {
        this.publicationRepository = publicationRepository;
        this.personRepository = personRepository;
        this.userRepository = userRepository;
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
        for (Publication pub : userPubs) {
            if (pub.getTitle() != null && pub.getTitle().toLowerCase().contains(lowerQuery)) {
                pubHits.add(new SearchResult.PublicationHit(
                        pub.getId(), pub.getTitle(), pub.getSubtitle()));
            }
        }

        // Search persons via a single database query instead of N queries
        if (!pubIds.isEmpty()) {
            String escapedQuery = escapeLikeWildcards(trimmedQuery);
            List<Person> matchedPersons = personRepository.searchByNameInPublications(
                    pubIds, escapedQuery, org.springframework.data.domain.PageRequest.of(0, MAX_PERSON_HITS));
            // Build a pubId→title map for the hit results
            java.util.Map<Long, String> pubTitleMap = new java.util.HashMap<>();
            for (Publication pub : userPubs) {
                pubTitleMap.put(pub.getId(), pub.getTitle() != null ? pub.getTitle() : "");
            }
            for (Person person : matchedPersons) {
                String pubTitle = pubTitleMap.getOrDefault(person.getPublicationId(), "");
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
