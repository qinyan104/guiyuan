package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.model.Family;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.FamilyRepository;
import com.genealogy.server.repository.PersonRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class PublicationPersonWriterMultiFamilyTest {

    @Mock
    private PersonRepository personRepository;
    @Mock
    private FamilyRepository familyRepository;
    @Mock
    private FamilyMemberRepository familyMemberRepository;
    @Mock
    private PhotoService photoService;

    private PublicationPersonWriter writer;

    @BeforeEach
    void setUp() {
        writer = new PublicationPersonWriter(personRepository, familyRepository, familyMemberRepository, photoService);
    }

    @Test
    void validateAllowsRemarriageAndAdoptionAcrossFamilies() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("people", Map.of(
                "p1", Map.of("id", "p1", "name", "父", "gender", "male"),
                "p2", Map.of("id", "p2", "name", "元配", "gender", "female"),
                "p3", Map.of("id", "p3", "name", "继室", "gender", "female"),
                "p4", Map.of("id", "p4", "name", "伯父", "gender", "male"),
                "p5", Map.of("id", "p5", "name", "嗣子", "gender", "male", "primaryParentFamilyId", "f3")
        ));
        data.put("families", Map.of(
                "f1", Map.of("id", "f1", "adults", List.of("p1", "p2"), "children", List.of("p5")),
                "f2", Map.of("id", "f2", "adults", List.of("p1", "p3"), "children", List.of(),
                        "adultRelations", Map.of("p3", "remarried")),
                "f3", Map.of("id", "f3", "adults", List.of("p4"), "children", List.of("p5"),
                        "childRelations", Map.of("p5", "adoptive"))
        ));

        writer.validatePublicationData(com.genealogy.server.types.PublicationData.fromMap(data));
    }

    @Test
    void validateRejectsInvalidPrimaryParentFamilyId() {
        Map<String, Object> data = Map.of(
                "people", Map.of(
                        "p1", Map.of("id", "p1", "name", "父", "gender", "male"),
                        "p2", Map.of("id", "p2", "name", "子", "gender", "male", "primaryParentFamilyId", "f999")
                ),
                "families", Map.of(
                        "f1", Map.of("id", "f1", "adults", List.of("p1"), "children", List.of("p2"))
                )
        );

        assertThatThrownBy(() -> writer.validatePublicationData(com.genealogy.server.types.PublicationData.fromMap(data)))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("主父母家庭");
    }

    @Test
    void validateRejectsMultiParentCycle() {
        Map<String, Object> data = Map.of(
                "people", Map.of(
                        "p1", Map.of("id", "p1", "name", "甲", "gender", "male"),
                        "p2", Map.of("id", "p2", "name", "乙", "gender", "male")
                ),
                "families", Map.of(
                        "f1", Map.of("id", "f1", "adults", List.of("p1"), "children", List.of("p2")),
                        "f2", Map.of("id", "f2", "adults", List.of("p2"), "children", List.of("p1"))
                )
        );

        assertThatThrownBy(() -> writer.validatePublicationData(com.genealogy.server.types.PublicationData.fromMap(data)))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("循环祖先引用");
    }

    @Test
    @SuppressWarnings("unchecked")
    void savePersistsRelationTypesAndPrimaryParentFamilyId() {
        AtomicLong personSeq = new AtomicLong(10);
        AtomicLong familySeq = new AtomicLong(100);
        when(personRepository.save(any(Person.class))).thenAnswer(inv -> {
            Person p = inv.getArgument(0);
            if (p.getId() == null) p.setId(personSeq.incrementAndGet());
            return p;
        });
        when(familyRepository.save(any(Family.class))).thenAnswer(inv -> {
            Family f = inv.getArgument(0);
            if (f.getId() == null) f.setId(familySeq.incrementAndGet());
            return f;
        });

        Map<String, Object> data = Map.of(
                "people", Map.of(
                        "p1", Map.of("id", "p1", "name", "嗣父", "gender", "male"),
                        "p2", Map.of("id", "p2", "name", "嗣子", "gender", "male", "primaryParentFamilyId", "f1")
                ),
                "families", Map.of(
                        "f1", Map.of(
                                "id", "f1",
                                "adults", List.of("p1"),
                                "children", List.of("p2"),
                                "childRelations", Map.of("p2", "adoptive")
                        )
                )
        );

        writer.savePersonsAndFamilies(1L, com.genealogy.server.types.PublicationData.fromMap(data), List.of(), List.of(), false);

        ArgumentCaptor<List<FamilyMember>> membersCaptor = ArgumentCaptor.forClass(List.class);
        verify(familyMemberRepository).saveAll(membersCaptor.capture());
        assertThat(membersCaptor.getValue())
                .anySatisfy(m -> {
                    assertThat(m.getRole()).isEqualTo("child");
                    assertThat(m.getRelationType()).isEqualTo("adoptive");
                });
    }
}
