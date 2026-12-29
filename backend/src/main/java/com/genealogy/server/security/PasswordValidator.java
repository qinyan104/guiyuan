package com.genealogy.server.security;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.nio.charset.StandardCharsets;

public class PasswordValidator implements ConstraintValidator<ValidPassword, String> {

    private static final int BCRYPT_MAX_BYTES = 72;

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        if (value == null) return false;
        if (value.length() < 8 || value.length() > 100) return false;
        if (value.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) return false;
        boolean hasLower = false, hasUpper = false, hasDigit = false;
        for (char c : value.toCharArray()) {
            if (Character.isLowerCase(c)) hasLower = true;
            else if (Character.isUpperCase(c)) hasUpper = true;
            else if (Character.isDigit(c)) hasDigit = true;
        }
        return hasLower && hasUpper && hasDigit;
    }
}
