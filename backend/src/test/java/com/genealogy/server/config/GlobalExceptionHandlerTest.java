package com.genealogy.server.config;

import com.genealogy.server.dto.ApiResponse;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.sql.SQLIntegrityConstraintViolationException;

import static org.junit.jupiter.api.Assertions.*;

class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

    /** 两个请求同时写入同一业务键（MySQL 1062）是 409，不是 500。 */
    @Test
    void duplicateKeyRaceMapsToConflict() {
        var cause = new SQLIntegrityConstraintViolationException(
                "Duplicate entry 'p1-7' for key 'person.ux_person_publication_person'", "23000", 1062);
        var error = new DataIntegrityViolationException("could not execute statement", cause);

        ResponseEntity<ApiResponse<Void>> response = handler.handleDataIntegrity(error);

        assertEquals(HttpStatus.CONFLICT, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(409, response.getBody().getCode());
        assertTrue(response.getBody().getMessage().contains("刷新"));
    }

    /** NOT NULL / 长度超限等真正的完整性 bug 不能被伪装成客户端冲突。 */
    @Test
    void nonUniqueIntegrityViolationStaysServerError() {
        var cause = new SQLIntegrityConstraintViolationException(
                "Column 'name' cannot be null", "23000", 1048);
        var error = new DataIntegrityViolationException("could not execute statement", cause);

        ResponseEntity<ApiResponse<Void>> response = handler.handleDataIntegrity(error);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        assertNotNull(response.getBody());
        assertEquals(500, response.getBody().getCode());
    }

    @Test
    void constraintViolationMapsToBadRequest() {
        @SuppressWarnings("unchecked")
        jakarta.validation.ConstraintViolation<Object> violation = org.mockito.Mockito.mock(jakarta.validation.ConstraintViolation.class);
        org.mockito.Mockito.when(violation.getMessage()).thenReturn("族谱 ID 必须为正数");
        var error = new jakarta.validation.ConstraintViolationException(java.util.Set.of(violation));

        ApiResponse<Void> response = handler.handleConstraintViolation(error);

        assertEquals(400, response.getCode());
        assertTrue(response.getMessage().contains("族谱 ID 必须为正数"));
    }
}
