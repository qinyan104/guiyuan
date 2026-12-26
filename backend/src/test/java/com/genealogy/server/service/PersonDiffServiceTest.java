package com.genealogy.server.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.dto.UpdatePersonRequest;
import com.genealogy.server.model.Person;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PersonDiffServiceTest {

    private PersonDiffService diffService;

    @BeforeEach
    void setUp() {
        diffService = new PersonDiffService(new ObjectMapper());
    }

    private Person existingPerson(String id, String name) {
        Person p = new Person();
        p.setPersonId(id);
        p.setName(name);
        p.setGender("male");
        p.setBirth("1950");
        p.setDeceased(false);
        p.setNote("旧备注");
        p.setPhotoId(10L);
        return p;
    }

    @Test
    void returnsEmptyArrayForNullOrEmptyInputs() {
        assertThat(diffService.computePersonDiff(null, Map.of())).isEqualTo("[]");
        assertThat(diffService.computePersonDiff(Map.of(), Map.of())).isEqualTo("[]");
        assertThat(diffService.computePersonDiff(
                Map.of("p1", com.genealogy.server.types.Person.builder().id("p1").name("张大明").build()),
                Map.of())).isEqualTo("[]");
    }

    @Test
    void computesFieldAndAvatarDiffAndTruncatesOversizedNotePreview() {
        Person existing = existingPerson("p1", "张大明");
        String longNote = "这是一段非常非常长的家族传记与生平经历记录，用来测试超过五百字符阈值时自动截断预览的能力。".repeat(15);
        var incoming = com.genealogy.server.types.Person.builder()
                .id("p1").name("张大明").gender("male").birth("1950")
                .deceased(false).note(longNote).avatarUrl("/api/photos/10")
                .build();

        String json = diffService.computePersonDiff(Map.of("p1", incoming), Map.of("p1", existing));

        assertThat(json.length()).isLessThanOrEqualTo(500);
        assertThat(json).contains("张大明").contains("备注").contains("...");
    }

    @Test
    void trimsTrailingPeopleWhenMultiplePeopleExceed500Chars() {
        Map<String, Person> cache = new LinkedHashMap<>();
        Map<String, com.genealogy.server.types.Person> incoming = new LinkedHashMap<>();
        for (int i = 1; i <= 10; i++) {
            String id = "p" + i;
            cache.put(id, existingPerson(id, "张成员" + i));
            incoming.put(id, com.genealogy.server.types.Person.builder()
                    .id(id).name("张新名" + i).gender("male").birth("1950").deceased(false).note("旧备注").build());
        }

        String json = diffService.computePersonDiff(incoming, cache);
        assertThat(json.length()).isLessThanOrEqualTo(500);
        assertThat(json).contains("张成员1");
    }

    @Test
    void computeSinglePersonDiffOnlyDiffsExplicitlyPresentFields() {
        Person existing = existingPerson("p1", "张建国");
        UpdatePersonRequest req = new UpdatePersonRequest();
        req.setName("张建军");
        req.setAvatarUrl("");

        String diff = diffService.computeSinglePersonDiff(existing, req, "p1");
        assertThat(diff).contains("姓名").contains("张建军").contains("头像").contains("已移除");
        assertThat(diff).doesNotContain("备注");

        UpdatePersonRequest noChange = new UpdatePersonRequest();
        noChange.setName("张建国");
        assertThat(diffService.computeSinglePersonDiff(existing, noChange, "p1")).isEqualTo("[]");
    }
}
