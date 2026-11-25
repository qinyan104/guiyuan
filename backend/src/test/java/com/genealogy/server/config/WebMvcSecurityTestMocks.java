package com.genealogy.server.config;

import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.security.JwtService;
import com.genealogy.server.service.RefreshTokenService;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;

/**
 * Shared security infrastructure mocks for {@code @WebMvcTest} slice tests.
 */
@TestConfiguration
@MockBean({
    JwtService.class,
    UserRepository.class,
    RefreshTokenService.class
})
public class WebMvcSecurityTestMocks {
}
