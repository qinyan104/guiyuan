package com.genealogy.server.search;

import com.genealogy.server.model.Publication;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SearchServiceTest {
    @Mock private PublicationRepository publicationRepository;
    @Mock private PersonRepository personRepository;
    @Mock private UserRepository userRepository;

    @Test
    void escapesLikeWildcardsAndCapsPersonResults() {
        User user = mock(User.class);
        when(user.getId()).thenReturn(7L);
        Publication publication = mock(Publication.class);
        when(publication.getId()).thenReturn(3L);
        when(publication.getTitle()).thenReturn("Clan");
        when(userRepository.findByUsername("hx")).thenReturn(Optional.of(user));
        when(publicationRepository.findAccessibleByUserId(7L)).thenReturn(List.of(publication));
        when(personRepository.searchByNameInPublications(eq(List.of(3L)), eq("!%!_!!"), any(Pageable.class)))
                .thenReturn(List.of());

        SearchService service = new SearchService(publicationRepository, personRepository, userRepository);
        service.search(" %_! ", "hx");

        ArgumentCaptor<Pageable> pageable = ArgumentCaptor.forClass(Pageable.class);
        verify(personRepository).searchByNameInPublications(eq(List.of(3L)), eq("!%!_!!"), pageable.capture());
        assertEquals(50, pageable.getValue().getPageSize());
        assertEquals(0, pageable.getValue().getPageNumber());
    }
}
