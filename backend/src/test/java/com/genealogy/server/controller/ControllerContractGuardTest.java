package com.genealogy.server.controller;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Positive;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AnnotationTypeFilter;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.lang.annotation.Annotation;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Parameter;
import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 架构守卫：防止控制器回归历史上反复出现的三类契约问题：
 * 1. 数值型 @PathVariable 漏加 @Positive 或控制器类漏加 @Validated（历史修复 11 次）；
 * 2. @RequestBody 使用裸 Map 而不是强类型 DTO（历史修复 10 次）；
 * 3. 已声明 Bean Validation 约束的 DTO 在 @RequestBody 上漏加 @Valid 导致约束失效。
 */
class ControllerContractGuardTest {

    private static final Set<Class<?>> NUMERIC_ID_TYPES = Set.of(Long.class, long.class, Integer.class, int.class);

    @Test
    void allControllersShouldSatisfyInputValidationAndTypedDtoContracts() throws ClassNotFoundException {
        List<Class<?>> controllers = findRestControllers();
        assertFalse(controllers.isEmpty(), "Expected at least one @RestController in com.genealogy.server.controller");

        List<String> violations = new ArrayList<>();
        for (Class<?> controller : controllers) {
            boolean classValidated = controller.isAnnotationPresent(Validated.class);
            for (Method method : controller.getDeclaredMethods()) {
                for (Parameter param : method.getParameters()) {
                    checkNumericPathVariable(controller, classValidated, method, param, violations);
                    checkRequestBody(controller, method, param, violations);
                }
            }
        }

        assertTrue(
                violations.isEmpty(),
                "Controller contract violations found:\n - " + String.join("\n - ", violations)
        );
    }

    private static void checkNumericPathVariable(
            Class<?> controller,
            boolean classValidated,
            Method method,
            Parameter param,
            List<String> violations
    ) {
        if (!param.isAnnotationPresent(PathVariable.class)) {
            return;
        }
        if (!NUMERIC_ID_TYPES.contains(param.getType())) {
            return;
        }
        boolean hasPositiveOrMin = param.isAnnotationPresent(Positive.class) || param.isAnnotationPresent(Min.class);
        if (!hasPositiveOrMin || !classValidated) {
            violations.add(String.format(
                    "%s.%s(%s %s): numeric @PathVariable requires @Positive/@Min and @Validated on %s.",
                    controller.getSimpleName(),
                    method.getName(),
                    param.getType().getSimpleName(),
                    param.getName(),
                    controller.getSimpleName()
            ));
        }
    }

    private static void checkRequestBody(
            Class<?> controller,
            Method method,
            Parameter param,
            List<String> violations
    ) {
        if (!param.isAnnotationPresent(RequestBody.class)) {
            return;
        }
        Class<?> bodyType = param.getType();
        if (Map.class.isAssignableFrom(bodyType)) {
            violations.add(String.format(
                    "%s.%s(%s): raw @RequestBody Map is forbidden. Define a typed record DTO in com.genealogy.server.dto and annotate the parameter with @Valid.",
                    controller.getSimpleName(),
                    method.getName(),
                    param.getName()
            ));
            return;
        }
        if (hasValidationConstraints(bodyType) && !param.isAnnotationPresent(Valid.class)) {
            violations.add(String.format(
                    "%s.%s(%s): DTO %s declares validation constraints but @RequestBody is missing @Valid. Add @Valid before @RequestBody.",
                    controller.getSimpleName(),
                    method.getName(),
                    param.getName(),
                    bodyType.getSimpleName()
            ));
        }
    }

    private static boolean hasValidationConstraints(Class<?> type) {
        if (type.isRecord()) {
            for (RecordComponent component : type.getRecordComponents()) {
                if (containsJakartaConstraint(component.getAnnotations())) {
                    return true;
                }
            }
        }
        for (Field field : type.getDeclaredFields()) {
            if (containsJakartaConstraint(field.getAnnotations())) {
                return true;
            }
        }
        return false;
    }

    private static boolean containsJakartaConstraint(Annotation[] annotations) {
        for (Annotation annotation : annotations) {
            String name = annotation.annotationType().getName();
            if (name.startsWith("jakarta.validation.constraints.") || annotation.annotationType() == Valid.class) {
                return true;
            }
        }
        return false;
    }

    private static List<Class<?>> findRestControllers() throws ClassNotFoundException {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false);
        scanner.addIncludeFilter(new AnnotationTypeFilter(RestController.class));
        List<Class<?>> result = new ArrayList<>();
        for (BeanDefinition candidate : scanner.findCandidateComponents("com.genealogy.server.controller")) {
            result.add(Class.forName(candidate.getBeanClassName()));
        }
        return result;
    }
}
