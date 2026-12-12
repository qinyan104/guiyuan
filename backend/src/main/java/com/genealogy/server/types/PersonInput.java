package com.genealogy.server.types;

import java.util.List;
import java.util.Set;

/** JSON field presence and deferred legacy validation, separate from typed person values. */
public record PersonInput(Set<String> fields, Set<String> nullFields, List<Violation> violations) {
    public static final PersonInput EMPTY = new PersonInput(Set.of(), Set.of(), List.of());

    public PersonInput {
        fields = Set.copyOf(fields);
        nullFields = Set.copyOf(nullFields);
        violations = List.copyOf(violations);
    }

    public record Violation(String field, String message) {}
}
