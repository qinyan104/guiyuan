package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.ChangeRequest;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.ChangeRequestRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.util.DateTextParser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class ReviewService {

    private static final Logger log = LoggerFactory.getLogger(ReviewService.class);

    private final ChangeRequestRepository changeRequestRepository;
    private final PersonRepository personRepository;
    private final UserRepository userRepository;
    private final PublicationRepository publicationRepository;

    public ReviewService(ChangeRequestRepository changeRequestRepository,
                         PersonRepository personRepository,
                         UserRepository userRepository) {
        this(changeRequestRepository, personRepository, userRepository, null);
    }

    @Autowired
    public ReviewService(ChangeRequestRepository changeRequestRepository,
                         PersonRepository personRepository,
                         UserRepository userRepository,
                         PublicationRepository publicationRepository) {
        this.changeRequestRepository = changeRequestRepository;
        this.personRepository = personRepository;
        this.userRepository = userRepository;
        this.publicationRepository = publicationRepository;
    }

    public List<Map<String, Object>> listReviews(Long publicationId, String status) {
        List<ChangeRequest> requests;
        if (status != null && !status.isEmpty()) {
            requests = changeRequestRepository.findByPublicationIdAndStatus(publicationId, status);
        } else {
            requests = changeRequestRepository.findByPublicationId(publicationId);
        }

        Map<Long, String> personNames = new HashMap<>();
        Map<Long, String> userNames = new HashMap<>();
        if (!requests.isEmpty()) {
            Set<Long> personIds = requests.stream().map(ChangeRequest::getPersonDbId).filter(Objects::nonNull).collect(Collectors.toSet());
            if (!personIds.isEmpty()) {
                personRepository.findAllById(personIds).forEach(p -> personNames.put(p.getId(), p.getName()));
            }
            Set<Long> userIds = requests.stream().map(ChangeRequest::getSubmittedBy).filter(Objects::nonNull).collect(Collectors.toSet());
            if (!userIds.isEmpty()) {
                userRepository.findAllById(userIds).forEach(u -> userNames.put(u.getId(), u.getUsername()));
            }
        }

        return requests.stream()
                .sorted(Comparator.comparing(ChangeRequest::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())).reversed())
                .map(cr -> {
                    String personName = personNames.getOrDefault(cr.getPersonDbId(), "未知");
                    String submitterName = userNames.getOrDefault(cr.getSubmittedBy(), "未知");

                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("id", cr.getId());
                    row.put("personDbId", cr.getPersonDbId());
                    row.put("personName", personName);
                    row.put("fieldName", cr.getFieldName());
                    row.put("oldValue", cr.getOldValue());
                    row.put("newValue", cr.getNewValue());
                    row.put("status", cr.getStatus());
                    row.put("submittedBy", cr.getSubmittedBy());
                    row.put("submitterName", submitterName);
                    row.put("reviewedBy", cr.getReviewedBy());
                    row.put("rejectReason", cr.getRejectReason());
                    row.put("createdAt", cr.getCreatedAt());
                    row.put("reviewedAt", cr.getReviewedAt());
                    return row;
                })
                .collect(Collectors.toList());
    }

    public Map<String, Object> getReviewDetail(Long requestId) {
        return getReviewDetail(null, requestId);
    }

    public Map<String, Object> getReviewDetail(Long publicationId, Long requestId) {
        ChangeRequest cr = findRequest(publicationId, requestId);

        Person person = personRepository.findById(cr.getPersonDbId())
                .orElseThrow(() -> new NotFoundException("人物记录不存在"));
        if (publicationId != null && !publicationId.equals(person.getPublicationId())) {
            throw new NotFoundException("人物记录不存在");
        }
        String personName = person.getName();
        String submitterName = userRepository.findById(cr.getSubmittedBy())
                .map(User::getUsername).orElse("未知");

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("id", cr.getId());
        detail.put("personDbId", cr.getPersonDbId());
        detail.put("personName", personName);
        detail.put("fieldName", cr.getFieldName());
        detail.put("oldValue", cr.getOldValue());
        detail.put("newValue", cr.getNewValue());
        detail.put("status", cr.getStatus());
        detail.put("submittedBy", cr.getSubmittedBy());
        detail.put("submitterName", submitterName);
        detail.put("reviewedBy", cr.getReviewedBy());
        detail.put("rejectReason", cr.getRejectReason());
        detail.put("createdAt", cr.getCreatedAt());
        detail.put("reviewedAt", cr.getReviewedAt());
        return detail;
    }

    @Transactional
    public void approve(Long requestId, Long reviewerId) {
        approve(null, requestId, reviewerId);
    }

    @Transactional
    public void approve(Long publicationId, Long requestId, Long reviewerId) {
        ChangeRequest cr = findRequest(publicationId, requestId);

        if (!"pending".equals(cr.getStatus())) {
            throw new BadRequestException("该修改已被处理");
        }

        Person person = personRepository.findById(cr.getPersonDbId())
                .orElseThrow(() -> new NotFoundException("人物记录不存在"));
        if (publicationId != null && !publicationId.equals(person.getPublicationId())) {
            throw new NotFoundException("人物记录不存在");
        }

        String field = cr.getFieldName();
        String value = cr.getNewValue();
        ProfileService.validateFieldValue(field, value);

        switch (field) {
            case "name" -> person.setName(value != null ? value : "");
            case "gender" -> person.setGender(value != null ? value : "unknown");
            case "birth" -> {
                person.setBirth(value);
                person.setBirthYear(DateTextParser.extractYear(value).orElse(null));
            }
            case "death" -> {
                person.setDeath(value);
                person.setDeathYear(DateTextParser.extractYear(value).orElse(null));
                if (value != null && !value.isBlank()) {
                    person.setDeceased(true);
                }
            }
            case "deceased" -> person.setDeceased("true".equals(value));
            case "note" -> person.setNote(value);
            default -> throw new BadRequestException("不支持的修改字段: " + field);
        }
        if (DataValidationService.hasDeathInfo(person.getDeath(), person.getDeathYear(), person.getDeathCalendar())) {
            person.setDeceased(true);
        }

        Map<String, Object> validationMap = new HashMap<>();
        validationMap.put("name", person.getName());
        validationMap.put("birth", person.getBirth());
        validationMap.put("death", person.getDeath());
        validationMap.put("deceased", person.getDeceased());
        DataValidationService.validatePersonDates(validationMap);
        DataValidationService.validatePersonLifeStatus(validationMap);

        personRepository.save(person);

        if (publicationRepository != null && person.getPublicationId() != null) {
            publicationRepository.findById(person.getPublicationId()).ifPresent(pub -> {
                pub.setUpdatedAt(LocalDateTime.now());
                publicationRepository.save(pub);
            });
        }

        cr.setStatus("approved");
        cr.setReviewedBy(reviewerId);
        cr.setReviewedAt(LocalDateTime.now());
        changeRequestRepository.save(cr);

        log.info("Approved change request {} for person {} field {}", requestId, person.getId(), field);
    }

    @Transactional
    public void reject(Long requestId, Long reviewerId, String reason) {
        reject(null, requestId, reviewerId, reason);
    }

    @Transactional
    public void reject(Long publicationId, Long requestId, Long reviewerId, String reason) {
        ChangeRequest cr = findRequest(publicationId, requestId);

        if (!"pending".equals(cr.getStatus())) {
            throw new BadRequestException("该修改已被处理");
        }

        cr.setStatus("rejected");
        cr.setReviewedBy(reviewerId);
        cr.setReviewedAt(LocalDateTime.now());
        cr.setRejectReason(reason);
        changeRequestRepository.save(cr);

        log.info("Rejected change request {} with reason: {}", requestId, reason);
    }

    @Transactional
    public void batchAction(List<Long> ids, String action, Long reviewerId, String reason) {
        batchAction(null, ids, action, reviewerId, reason);
    }

    @Transactional
    public void batchAction(Long publicationId, List<Long> ids, String action, Long reviewerId, String reason) {
        for (Long id : ids) {
            if ("approve".equals(action)) {
                approve(publicationId, id, reviewerId);
            } else if ("reject".equals(action)) {
                reject(publicationId, id, reviewerId, reason);
            } else {
                throw new BadRequestException("无效的操作: " + action);
            }
        }
    }

    private ChangeRequest findRequest(Long publicationId, Long requestId) {
        ChangeRequest cr = (publicationId == null
                ? changeRequestRepository.findByIdForUpdate(requestId).or(() -> changeRequestRepository.findById(requestId))
                : changeRequestRepository.findByIdForUpdate(requestId)
                        .filter(found -> publicationId.equals(found.getPublicationId()))
                        .or(() -> changeRequestRepository.findByIdAndPublicationId(requestId, publicationId)))
                .orElseThrow(() -> new NotFoundException("审批记录不存在"));
        return cr;
    }
}
