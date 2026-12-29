package com.genealogy.server.service;

import com.genealogy.server.auth.AccessPermission;
import com.genealogy.server.auth.UserSubject;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.ChangeRequest;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.Publication;
import com.genealogy.server.repository.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

@Service
public class ProfileService {

    private static final Logger log = LoggerFactory.getLogger(ProfileService.class);
    private static final Set<String> ALLOWED_PROFILE_FIELDS = Set.of(
            "name", "gender", "birth", "death", "deceased", "note");
    private static final Set<String> ALLOWED_GENDERS = Set.of("male", "female", "unknown", "m", "f");

    private final PersonClaimRepository personClaimRepository;
    private final PersonRepository personRepository;
    private final PublicationRepository publicationRepository;
    private final ChangeRequestRepository changeRequestRepository;
    private final PersonClaimService personClaimService;
    private final PublicationAuthorizationService authorizationService;

    public ProfileService(PersonClaimRepository personClaimRepository,
            PersonRepository personRepository,
            PublicationRepository publicationRepository,
            ChangeRequestRepository changeRequestRepository,
            PersonClaimService personClaimService,
            PublicationAuthorizationService authorizationService) {
        this.personClaimRepository = personClaimRepository;
        this.personRepository = personRepository;
        this.publicationRepository = publicationRepository;
        this.changeRequestRepository = changeRequestRepository;
        this.personClaimService = personClaimService;
        this.authorizationService = authorizationService;
    }

    private void requirePublicationMembership(Long userId, Long publicationId) {
        authorizationService.require(new UserSubject(userId, "USER", ""), publicationId, AccessPermission.READ_REDACTED);
    }

    public Map<String, Object> getMyProfile(Long userId) {
        PersonClaim claim = personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(userId, "ACTIVE")
                .orElseThrow(() -> new NotFoundException("当前账号未认领族谱人物"));

        requirePublicationMembership(userId, claim.getPublicationId());

        Person person = personRepository.findById(claim.getPersonDbId())
                .filter(p -> claim.getPublicationId().equals(p.getPublicationId()))
                .orElseThrow(() -> new NotFoundException("关联的人物记录不存在"));

        Publication pub = publicationRepository.findById(claim.getPublicationId())
                .orElse(null);

        boolean hasPending = changeRequestRepository.existsByPersonDbIdAndStatus(person.getId(), "pending");

        Map<String, Object> personData = new LinkedHashMap<>();
        personData.put("name", person.getName());
        personData.put("gender", person.getGender());
        personData.put("birth", person.getBirth());
        personData.put("death", person.getDeath());
        personData.put("deceased", Boolean.TRUE.equals(person.getDeceased()));
        personData.put("note", person.getNote());
        if (person.getPhotoId() != null) {
            personData.put("avatarUrl", "/api/photos/" + person.getPhotoId());
        }

        Map<String, Object> pubData = new LinkedHashMap<>();
        pubData.put("id", claim.getPublicationId());
        pubData.put("title", pub != null ? pub.getTitle() : "");

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("person", personData);
        result.put("publication", pubData);
        result.put("hasPendingChanges", hasPending);
        result.put("personDbId", person.getId());

        return result;
    }

    @Transactional
    public void updateMyName(Long userId, String name) {
        if (name == null || name.isBlank()) {
            throw new BadRequestException("姓名不能为空");
        }
        String trimmed = name.trim();
        if (trimmed.length() > 100) {
            throw new BadRequestException("姓名长度不能超过 100 个字符");
        }
        PersonClaim claim = personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(userId, "ACTIVE")
                .orElseThrow(() -> new NotFoundException("当前账号未认领族谱人物"));
        requirePublicationMembership(userId, claim.getPublicationId());
        submitProfileChange(userId, claim.getPublicationId(), claim.getPersonDbId(), Map.of("name", trimmed));
    }

    @Transactional
    public void submitProfileChange(Long userId, Map<String, Object> changes) {
        PersonClaim claim = personClaimRepository.findFirstByUserIdAndStatusOrderByUpdatedAtDesc(userId, "ACTIVE")
                .orElseThrow(() -> new NotFoundException("当前账号未认领族谱人物"));
        submitProfileChange(userId, claim.getPublicationId(), claim.getPersonDbId(), changes);
    }

    @Transactional
    public void submitProfileChange(Long userId, Long publicationId, Long targetPersonDbId,
            Map<String, Object> changes) {
        requirePublicationMembership(userId, publicationId);

        Set<Long> allowed = personClaimService.getAllowedReviewPersonIds(publicationId, userId);
        if (!allowed.contains(targetPersonDbId)) {
            throw new ForbiddenException("仅支持提交本人或未独立认领的直系亲属档案修改");
        }

        Person person = personRepository.findById(targetPersonDbId)
                .filter(p -> publicationId.equals(p.getPublicationId()))
                .orElseThrow(() -> new NotFoundException("关联的人物记录不存在"));

        if (changeRequestRepository.existsByPersonDbIdAndStatus(person.getId(), "pending")) {
            throw new BadRequestException("已有待审核的修改，请等待审核完成后再提交");
        }

        for (Map.Entry<String, Object> entry : changes.entrySet()) {
            String field = entry.getKey();
            if (!ALLOWED_PROFILE_FIELDS.contains(field)) {
                throw new BadRequestException("不支持修改字段: " + field);
            }
            String newValue = entry.getValue() != null ? entry.getValue().toString() : null;
            validateFieldValue(field, newValue);

            String oldValue = switch (field) {
                case "name" -> person.getName();
                case "gender" -> person.getGender();
                case "birth" -> person.getBirth();
                case "death" -> person.getDeath();
                case "deceased" -> person.getDeceased() != null ? person.getDeceased().toString() : "false";
                case "note" -> person.getNote();
                default -> null;
            };

            if (newValue == null && oldValue == null)
                continue;
            if (newValue != null && newValue.equals(oldValue))
                continue;

            ChangeRequest cr = new ChangeRequest();
            cr.setPublicationId(publicationId);
            cr.setPersonDbId(person.getId());
            cr.setFieldName(field);
            cr.setOldValue(oldValue);
            cr.setNewValue(newValue);
            cr.setSubmittedBy(userId);
            changeRequestRepository.save(cr);
        }

        log.info("User {} submitted profile changes for person {} in publication {}", userId, person.getId(),
                publicationId);
    }

    static void validateFieldValue(String field, String value) {
        if (value == null) {
            return;
        }
        switch (field) {
            case "name" -> {
                if (value.isBlank() || value.length() > 100) {
                    throw new BadRequestException("姓名不能为空且长度不能超过 100 个字符");
                }
            }
            case "gender" -> {
                if (!ALLOWED_GENDERS.contains(value)) {
                    throw new BadRequestException("不支持的性别值: " + value);
                }
            }
            case "birth", "death" -> {
                if (value.length() > 100) {
                    throw new BadRequestException("日期文本长度不能超过 100 个字符");
                }
            }
            case "deceased" -> {
                if (!"true".equals(value) && !"false".equals(value)) {
                    throw new BadRequestException("在世状态必须为 true 或 false");
                }
            }
            case "note" -> {
                if (value.length() > 5000) {
                    throw new BadRequestException("附记长度不能超过 5000 个字符");
                }
            }
            default -> throw new BadRequestException("不支持修改字段: " + field);
        }
    }
}
