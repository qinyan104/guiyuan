package com.genealogy.server.service;

import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ConflictException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.model.FamilyMember;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.PersonClaimInvite;
import com.genealogy.server.model.PublicationAccess;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.FamilyMemberRepository;
import com.genealogy.server.repository.PersonClaimInviteRepository;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.UserRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;

@Service
public class PersonClaimService {

    private static final String CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 8;
    private static final int INVITE_EXPIRY_DAYS = 7;
    private static final int MAX_ACTIVE_INVITES_PER_PUB = 50;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final PersonClaimRepository claimRepository;
    private final PersonClaimInviteRepository inviteRepository;
    private final PersonRepository personRepository;
    private final FamilyMemberRepository familyMemberRepository;
    private final PublicationAccessRepository accessRepository;
    private final UserRepository userRepository;

    public PersonClaimService(PersonClaimRepository claimRepository,
                              PersonClaimInviteRepository inviteRepository,
                              PersonRepository personRepository,
                              FamilyMemberRepository familyMemberRepository,
                              PublicationAccessRepository accessRepository,
                              UserRepository userRepository) {
        this.claimRepository = claimRepository;
        this.inviteRepository = inviteRepository;
        this.personRepository = personRepository;
        this.familyMemberRepository = familyMemberRepository;
        this.accessRepository = accessRepository;
        this.userRepository = userRepository;
    }

    @Transactional
    public Map<String, Object> createInvite(Long publicationId, Long personDbId, Long operatorUserId) {
        Person person = requirePersonInPublication(publicationId, personDbId);
        if (claimRepository.findByPublicationIdAndPersonDbIdAndStatus(publicationId, personDbId, "ACTIVE").isPresent()) {
            throw new ConflictException("该人物已被认领");
        }
        // 作废同一人物的历史未用认领码，避免旧码长期残留或撤销后被重复使用。
        inviteRepository.deleteUnusedByPublicationIdAndPersonDbId(publicationId, personDbId);
        if (inviteRepository.countByPublicationIdAndUsedAtIsNullAndExpiresAtAfter(publicationId, LocalDateTime.now())
                >= MAX_ACTIVE_INVITES_PER_PUB) {
            throw new BadRequestException("当前有效认领码数量已达上限（" + MAX_ACTIVE_INVITES_PER_PUB + "）");
        }

        String code = generateUniqueCode();
        PersonClaimInvite invite = new PersonClaimInvite();
        invite.setPublicationId(publicationId);
        invite.setPersonDbId(personDbId);
        invite.setCode(code);
        invite.setCreatedBy(operatorUserId);
        invite.setExpiresAt(LocalDateTime.now().plusDays(INVITE_EXPIRY_DAYS));
        invite = inviteRepository.save(invite);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", invite.getId());
        result.put("publicationId", publicationId);
        result.put("personDbId", personDbId);
        result.put("personName", person.getName());
        result.put("code", invite.getCode());
        result.put("expiresAt", invite.getExpiresAt());
        return result;
    }

    @Transactional
    public Map<String, Object> redeemInvite(String rawCode, Long userId) {
        String code = rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
        if (code.isEmpty()) {
            throw new BadRequestException("认领码不能为空");
        }
        PersonClaimInvite invite = inviteRepository.findByCode(code)
                .orElseThrow(() -> new NotFoundException("认领码无效或不存在"));
        if (invite.getUsedAt() != null) {
            throw new ConflictException("该认领码已被使用");
        }
        if (invite.getExpiresAt().isBefore(LocalDateTime.now())) {
            throw new BadRequestException("该认领码已过期");
        }

        Long publicationId = invite.getPublicationId();
        Long personDbId = invite.getPersonDbId();
        Person person = requirePersonInPublication(publicationId, personDbId);

        Optional<PersonClaim> activeForPerson = claimRepository
                .findByPublicationIdAndPersonDbIdAndStatus(publicationId, personDbId, "ACTIVE");
        if (activeForPerson.isPresent() && !activeForPerson.get().getUserId().equals(userId)) {
            throw new ConflictException("该人物已被其他用户认领");
        }

        PersonClaim claim = activeForPerson.orElseGet(() -> {
            PersonClaim created = new PersonClaim();
            created.setPublicationId(publicationId);
            created.setPersonDbId(personDbId);
            created.setUserId(userId);
            created.setStatus("ACTIVE");
            created.setReviewedBy(invite.getCreatedBy());
            return claimRepository.save(created);
        });

        ensureViewerAccess(publicationId, userId);

        int marked = inviteRepository.markUsedIfUnused(invite.getId(), userId, LocalDateTime.now());
        if (marked != 1) {
            throw new ConflictException("该认领码已被使用或已过期");
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("claimId", claim.getId());
        result.put("publicationId", publicationId);
        result.put("personDbId", personDbId);
        result.put("personName", person.getName());
        result.put("status", claim.getStatus());
        return result;
    }

    @Transactional
    public Map<String, Object> submitClaimRequest(Long publicationId, Long personDbId, Long userId, String verifyNote) {
        Person person = requirePersonInPublication(publicationId, personDbId);
        if (claimRepository.findByPublicationIdAndPersonDbIdAndStatus(publicationId, personDbId, "ACTIVE").isPresent()) {
            throw new ConflictException("该人物已被认领");
        }
        // 作废同一人物的历史未用认领码，避免旧码长期残留或撤销后被重复使用。
        inviteRepository.deleteUnusedByPublicationIdAndPersonDbId(publicationId, personDbId);
        if (inviteRepository.countByPublicationIdAndUsedAtIsNullAndExpiresAtAfter(publicationId, LocalDateTime.now())
                >= MAX_ACTIVE_INVITES_PER_PUB) {
            throw new BadRequestException("当前有效认领码数量已达上限（" + MAX_ACTIVE_INVITES_PER_PUB + "）");
        }

        Optional<PersonClaim> existingPending = claimRepository
                .findByPublicationIdAndPersonDbIdAndUserIdAndStatus(publicationId, personDbId, userId, "PENDING");
        if (existingPending.isPresent()) {
            return toClaimMap(existingPending.get(), person.getName(), null);
        }

        PersonClaim claim = new PersonClaim();
        claim.setPublicationId(publicationId);
        claim.setPersonDbId(personDbId);
        claim.setUserId(userId);
        claim.setStatus("PENDING");
        claim.setVerifyNote(verifyNote != null ? verifyNote.trim() : null);
        try {
            claim = claimRepository.save(claim);
        } catch (DataIntegrityViolationException e) {
            throw new ConflictException("该人物已被其他用户认领");
        }

        return toClaimMap(claim, person.getName(), null);
    }

    public List<Map<String, Object>> listClaims(Long publicationId) {
        List<PersonClaim> claims = claimRepository.findByPublicationId(publicationId);
        Map<Long, String> personNames = new HashMap<>();
        for (Person p : personRepository.findByPublicationId(publicationId)) {
            personNames.put(p.getId(), p.getName());
        }
        Map<Long, User> users = new HashMap<>();
        Set<Long> userIds = claims.stream().map(PersonClaim::getUserId).filter(Objects::nonNull).collect(java.util.stream.Collectors.toSet());
        if (!userIds.isEmpty()) {
            userRepository.findAllById(userIds).forEach(u -> users.put(u.getId(), u));
        }

        return claims.stream()
                .sorted(Comparator.comparing(PersonClaim::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())).reversed())
                .map(claim -> toClaimMap(claim, personNames.getOrDefault(claim.getPersonDbId(), "未知"), users.get(claim.getUserId())))
                .toList();
    }

    @Transactional
    public Map<String, Object> approveClaim(Long publicationId, Long claimId, Long reviewerUserId) {
        PersonClaim claim = claimRepository.findById(claimId)
                .filter(c -> publicationId.equals(c.getPublicationId()))
                .orElseThrow(() -> new NotFoundException("认领申请不存在"));
        if (!"PENDING".equals(claim.getStatus())) {
            throw new ConflictException("该认领申请已处理");
        }

        // 对关联人物加行锁，串行化同一人物的并发审批与邀请兑换
        final Long personDbId = claim.getPersonDbId();
        Optional<Person> lockedPerson = personRepository.findByIdForUpdate(personDbId)
                .or(() -> personRepository.findById(personDbId));

        Optional<PersonClaim> active = claimRepository
                .findByPublicationIdAndPersonDbIdAndStatus(publicationId, claim.getPersonDbId(), "ACTIVE");
        if (active.isPresent() && !active.get().getId().equals(claimId)) {
            throw new ConflictException("该人物已被其他用户认领");
        }

        claim.setStatus("ACTIVE");
        claim.setReviewedBy(reviewerUserId);
        try {
            claim = claimRepository.save(claim);
        } catch (DataIntegrityViolationException e) {
            throw new ConflictException("该人物已被其他用户认领");
        }
        inviteRepository.deleteUnusedByPublicationIdAndPersonDbId(publicationId, claim.getPersonDbId());
        ensureViewerAccess(publicationId, claim.getUserId());

        String personName = lockedPerson.map(Person::getName).orElse("未知");
        return toClaimMap(claim, personName, userRepository.findById(claim.getUserId()).orElse(null));
    }

    @Transactional
    public void revokeClaim(Long publicationId, Long claimId, Long reviewerUserId) {
        PersonClaim claim = claimRepository.findById(claimId)
                .filter(c -> publicationId.equals(c.getPublicationId()))
                .orElseThrow(() -> new NotFoundException("认领记录不存在"));

        claim.setStatus("REVOKED");
        claim.setReviewedBy(reviewerUserId);
        claimRepository.save(claim);
        // 撤销认领时同步作废该人物未使用的旧认领码，防止被撤销者凭旧码重新认领夺回访问权。
        inviteRepository.deleteUnusedByPublicationIdAndPersonDbId(publicationId, claim.getPersonDbId());

        // 仅当用户在本族谱不再持有其他有效认领时，才清理 VIEWER 权限
        boolean hasOtherActiveClaim = !claimRepository
                .findAllByPublicationIdAndUserIdAndStatus(publicationId, claim.getUserId(), "ACTIVE")
                .isEmpty();
        if (!hasOtherActiveClaim) {
            accessRepository.findByPublicationIdAndUserId(publicationId, claim.getUserId())
                    .filter(access -> "VIEWER".equals(access.getRole()))
                    .ifPresent(accessRepository::delete);
        }
    }

    /**
     * 计算用户在指定族谱内可提交修订审核的直系家庭作用域：
     * 本人 + 配偶 + 父母 + 子女；若直系亲属已有他人独立 ACTIVE 认领，则排除该亲属以防越权。
     */
    public Set<Long> getAllowedReviewPersonIds(Long publicationId, Long userId) {
        List<PersonClaim> selfClaims = claimRepository
                .findAllByPublicationIdAndUserIdAndStatus(publicationId, userId, "ACTIVE");
        if (selfClaims.isEmpty()) {
            return Set.of();
        }
        Set<Long> selfPersonDbIds = new LinkedHashSet<>();
        Set<Long> familyScope = new LinkedHashSet<>();
        Set<Long> relatedFamilyIds = new LinkedHashSet<>();
        for (PersonClaim selfClaim : selfClaims) {
            Long selfPersonDbId = selfClaim.getPersonDbId();
            selfPersonDbIds.add(selfPersonDbId);
            familyScope.add(selfPersonDbId);
        }
        if (!selfPersonDbIds.isEmpty()) {
            for (FamilyMember fm : familyMemberRepository.findByPersonDbIdIn(selfPersonDbIds)) {
                relatedFamilyIds.add(fm.getFamilyDbId());
            }
        }
        if (!relatedFamilyIds.isEmpty()) {
            List<FamilyMember> peers = familyMemberRepository
                    .findByFamilyDbIdInOrderByFamilyDbIdAscSortOrderAsc(relatedFamilyIds);
            for (FamilyMember peer : peers) {
                familyScope.add(peer.getPersonDbId());
            }
        }

        List<PersonClaim> activeClaims = claimRepository.findByPublicationIdAndStatus(publicationId, "ACTIVE");
        for (PersonClaim other : activeClaims) {
            if (!other.getUserId().equals(userId) && !selfPersonDbIds.contains(other.getPersonDbId())) {
                familyScope.remove(other.getPersonDbId());
            }
        }

        return familyScope;
    }

    private Person requirePersonInPublication(Long publicationId, Long personDbId) {
        Person person = personRepository.findByIdForUpdate(personDbId)
                .or(() -> personRepository.findById(personDbId))
                .orElseThrow(() -> new NotFoundException("人物记录不存在"));
        if (!publicationId.equals(person.getPublicationId())) {
            throw new BadRequestException("人物不属于当前族谱");
        }
        return person;
    }

    private void ensureViewerAccess(Long publicationId, Long userId) {
        if (accessRepository.findByPublicationIdAndUserId(publicationId, userId).isEmpty()) {
            PublicationAccess access = new PublicationAccess();
            access.setPublicationId(publicationId);
            access.setUserId(userId);
            access.setRole("VIEWER");
            accessRepository.save(access);
        }
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 10; attempt++) {
            StringBuilder sb = new StringBuilder(CODE_LENGTH);
            for (int i = 0; i < CODE_LENGTH; i++) {
                sb.append(CODE_CHARS.charAt(RANDOM.nextInt(CODE_CHARS.length())));
            }
            String candidate = sb.toString();
            if (inviteRepository.findByCode(candidate).isEmpty()) {
                return candidate;
            }
        }
        return UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase(Locale.ROOT);
    }

    private Map<String, Object> toClaimMap(PersonClaim claim, String personName, User user) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", claim.getId());
        map.put("publicationId", claim.getPublicationId());
        map.put("personDbId", claim.getPersonDbId());
        map.put("personName", personName);
        map.put("userId", claim.getUserId());
        map.put("username", user != null ? user.getUsername() : null);
        map.put("nickname", user != null ? user.getNickname() : null);
        map.put("status", claim.getStatus());
        map.put("verifyNote", claim.getVerifyNote());
        map.put("createdAt", claim.getCreatedAt());
        map.put("updatedAt", claim.getUpdatedAt());
        return map;
    }
}
