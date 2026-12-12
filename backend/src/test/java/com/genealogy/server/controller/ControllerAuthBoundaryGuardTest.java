package com.genealogy.server.controller;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 架构守卫：防止控制器绕过 {@code CurrentUserResolver} 自行解析登录态或把未登录错误抛成 403/500
 * （历史提交 5741c3d 修复了 8 个控制器共 47 处同类回归）。
 */
class ControllerAuthBoundaryGuardTest {

    private static final Pattern RAW_ATTR_PATTERN =
            Pattern.compile("getAttribute\\(\\s*\"(?:currentUsername|cachedUser)\"\\s*\\)");
    private static final Pattern SECURITY_CONTEXT_PATTERN =
            Pattern.compile("\\bSecurityContextHolder\\b");
    private static final Pattern FORBIDDEN_UNAUTH_PATTERN =
            Pattern.compile("new\\s+ForbiddenException\\(\\s*\"[^\"]*未登录");

    @Test
    void controllersMustDelegateAuthResolutionToCurrentUserResolver() throws IOException {
        Path controllerDir = Path.of("src/main/java/com/genealogy/server/controller");
        assertTrue(Files.isDirectory(controllerDir), "Expected controller directory at " + controllerDir.toAbsolutePath());

        List<String> violations = new ArrayList<>();
        try (Stream<Path> files = Files.list(controllerDir)) {
            List<Path> controllers = files
                    .filter(p -> p.getFileName().toString().endsWith("Controller.java"))
                    .sorted()
                    .toList();
            assertFalse(controllers.isEmpty(), "Expected at least one *Controller.java");

            for (Path file : controllers) {
                String source = Files.readString(file, StandardCharsets.UTF_8);
                violations.addAll(findViolations(file.getFileName().toString(), source));
            }
        }

        assertTrue(
                violations.isEmpty(),
                "Controller auth boundary violations found:\n - " + String.join("\n - ", violations)
        );
    }

    @Test
    void guardCatchesHistoricalPre5741c3dControllerMistake() {
        String pre5741c3dSnippet = """
                String username = (String) request.getAttribute("currentUsername");
                if (username == null) throw new ForbiddenException("未登录");
                """;
        List<String> violations = findViolations("ReviewController.java@5741c3d~1", pre5741c3dSnippet);
        assertTrue(violations.stream().anyMatch(v -> v.contains("currentUsername")),
                "Expected guard to catch raw currentUsername attribute read");
        assertTrue(violations.stream().anyMatch(v -> v.contains("UnauthorizedException")),
                "Expected guard to catch ForbiddenException(\"未登录\")");
    }

    static List<String> findViolations(String fileName, String source) {
        List<String> violations = new ArrayList<>();
        if (RAW_ATTR_PATTERN.matcher(source).find()) {
            violations.add(fileName
                    + ": reads raw request attribute currentUsername/cachedUser. "
                    + "Use CurrentUserResolver.requireUser / requireSubject / requireUserId / authenticatedUsername instead.");
        }
        if (SECURITY_CONTEXT_PATTERN.matcher(source).find()) {
            violations.add(fileName
                    + ": accesses SecurityContextHolder directly. "
                    + "Use CurrentUserResolver instead so authentication semantics stay uniform.");
        }
        if (FORBIDDEN_UNAUTH_PATTERN.matcher(source).find()) {
            violations.add(fileName
                    + ": throws ForbiddenException for unauthenticated state (403). "
                    + "Use CurrentUserResolver (throws UnauthorizedException / 401) so frontend token refresh triggers.");
        }
        return violations;
    }
}
