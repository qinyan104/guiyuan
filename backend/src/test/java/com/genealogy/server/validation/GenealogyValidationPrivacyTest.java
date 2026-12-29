package com.genealogy.server.validation;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.CurrentUserResolver;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.service.PublicationAuthorizationService;
import com.genealogy.server.service.PublicationViewProjector;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 校验消息会内嵌在世者的生卒年与亲属姓名，VIEWER 必须和详情接口一样按脱敏配置处理。
 */
class GenealogyValidationPrivacyTest {

    private static final long PUB_ID = 7L;

    private final GenealogyValidationEngine engine = mock(GenealogyValidationEngine.class);
    private final CurrentUserResolver resolver = mock(CurrentUserResolver.class);
    private final PublicationAuthorizationService authorizationService = mock(PublicationAuthorizationService.class);
    private final PublicationViewProjector viewProjector = new PublicationViewProjector(new ObjectMapper());
    private final GenealogyValidationController controller = new GenealogyValidationController(
            engine, resolver, authorizationService, viewProjector);
    private final HttpServletRequest request = mock(HttpServletRequest.class);
    private final UserSubject viewer = new UserSubject(11L, "USER", "viewer");

    private static final ValidationFinding SENSITIVE = new ValidationFinding(
            ValidationSeverity.ERROR, "GEN_001", "p1", null,
            "人物「张三」的出生日期 2001-05-01 晚于当前时间", "请检查生卒日期");

    private void givenSubject(UserSubject subject, String role, String profileJson) {
        when(resolver.requireSubject(request)).thenReturn(subject);
        doNothing().when(authorizationService).require(any(), eq(PUB_ID), eq(AccessPermission.READ_FULL));
        PublicationAccess access = new PublicationAccess();
        access.setUserId(subject.getUserId());
        access.setPublicationId(PUB_ID);
        access.setRole(role);
        access.setRedactionProfile(profileJson);
        when(authorizationService.getAccess(subject.getUserId(), PUB_ID)).thenReturn(Optional.of(access));
        when(engine.validate(PUB_ID)).thenReturn(List.of(SENSITIVE));
        when(engine.validatePerson(PUB_ID, "p1")).thenReturn(List.of(SENSITIVE));
    }

    @Test
    void viewerWithDefaultProfileNeverSeesLivingDetailsInMessages() {
        givenSubject(viewer, "VIEWER", null);

        List<ValidationFinding> findings = controller.validate(PUB_ID, request).getData();

        assertThat(findings).hasSize(1);
        ValidationFinding finding = findings.get(0);
        assertThat(finding.ruleId()).isEqualTo("GEN_001");
        assertThat(finding.severity()).isEqualTo(ValidationSeverity.ERROR);
        assertThat(finding.personId()).isEqualTo("p1");
        assertThat(finding.message()).doesNotContain("张三").doesNotContain("2001");
        assertThat(finding.suggestion()).isNull();
    }

    @Test
    void viewerSinglePersonValidationIsAlsoSanitized() {
        givenSubject(viewer, "VIEWER", "{\"hideLivingSensitive\":true}");

        List<ValidationFinding> findings = controller.validatePerson(PUB_ID, "p1", request).getData();

        assertThat(findings).hasSize(1);
        assertThat(findings.get(0).message()).doesNotContain("张三").doesNotContain("2001");
        assertThat(findings.get(0).ruleId()).isEqualTo("GEN_001");
    }

    @Test
    void viewerWithExplicitNonRedactingProfileKeepsMessages() {
        givenSubject(viewer, "VIEWER", "{\"name\":\"NONE\",\"gender\":\"NONE\",\"dates\":\"NONE\",\"note\":\"NONE\",\"photo\":\"ALL\"}");

        List<ValidationFinding> findings = controller.validate(PUB_ID, request).getData();

        assertThat(findings).containsExactly(SENSITIVE);
    }

    @Test
    void ownerAlwaysKeepsMessages() {
        givenSubject(new UserSubject(1L, "USER", "owner"), "OWNER", null);

        List<ValidationFinding> findings = controller.validate(PUB_ID, request).getData();

        assertThat(findings).containsExactly(SENSITIVE);
    }
}
