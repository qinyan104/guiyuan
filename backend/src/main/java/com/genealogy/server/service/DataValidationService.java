package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.util.DateTextParser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Component
public class DataValidationService {

    private static final Logger log = LoggerFactory.getLogger(DataValidationService.class);

    public static void validatePersonDates(Map<String, Object> person) {
        String birth = (String) person.get("birth");
        String death = (String) person.get("death");
        var birthYear = extractStructuredYear(person.get("birthYear"))
                .or(() -> (birth != null && !birth.isBlank()) ? DateTextParser.extractYear(birth) : java.util.Optional.empty());
        var deathYear = extractStructuredYear(person.get("deathYear"))
                .or(() -> (death != null && !death.isBlank()) ? DateTextParser.extractYear(death) : java.util.Optional.empty());
        if (birthYear.isPresent() && deathYear.isPresent()
                && birthYear.get() > deathYear.get()) {
            throw new BadRequestException("出生年份不能晚于去世年份");
        }
    }

    private static java.util.Optional<Integer> extractStructuredYear(Object value) {
        if (value instanceof Number n) {
            return java.util.Optional.of(n.intValue());
        }
        if (value instanceof String s && !s.isBlank()) {
            try {
                return java.util.Optional.of(Integer.parseInt(s.trim()));
            } catch (NumberFormatException ignored) {
                return java.util.Optional.empty();
            }
        }
        return java.util.Optional.empty();
    }

    public static void validatePersonLifeStatus(Map<String, Object> person) {
        Boolean deceased = (Boolean) person.get("deceased");
        String death = (String) person.get("death");
        if (Boolean.TRUE.equals(deceased) && (death == null || death.isBlank())) {
            throw new BadRequestException("已故人物必须填写去世日期");
        }
    }

    public static void checkCircularAncestry(Map<String, String> childToParent) {
        Map<String, List<String>> multi = new HashMap<>();
        childToParent.forEach((child, parent) -> {
            if (parent != null) {
                multi.put(child, List.of(parent));
            }
        });
        checkCircularAncestryMultiParent(multi);
    }

    public static void checkCircularAncestryMultiParent(Map<String, List<String>> childToParents) {
        for (String startId : childToParents.keySet()) {
            Set<String> visited = new HashSet<>();
            ArrayDeque<String> queue = new ArrayDeque<>(childToParents.getOrDefault(startId, List.of()));
            while (!queue.isEmpty()) {
                String current = queue.poll();
                if (current == null) {
                    continue;
                }
                if (current.equals(startId)) {
                    throw new BadRequestException(
                        "检测到循环祖先引用：人物 " + startId + " 的祖先链中包含自身");
                }
                if (!visited.add(current) || visited.size() >= 200) {
                    continue;
                }
                for (String nextParent : childToParents.getOrDefault(current, List.of())) {
                    if (nextParent != null) {
                        queue.add(nextParent);
                    }
                }
            }
        }
    }
}
