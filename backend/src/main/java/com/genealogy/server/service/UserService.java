package com.genealogy.server.service;

import com.genealogy.server.dto.LoginRequest;
import com.genealogy.server.dto.RegisterRequest;
import com.genealogy.server.exception.BadRequestException;
import com.genealogy.server.exception.ForbiddenException;
import com.genealogy.server.exception.NotFoundException;
import com.genealogy.server.exception.UnauthorizedException;
import com.genealogy.server.model.Person;
import com.genealogy.server.model.PersonClaim;
import com.genealogy.server.model.Publication;
import com.genealogy.server.model.UploadedFile;
import com.genealogy.server.model.User;
import com.genealogy.server.repository.PersonClaimRepository;
import com.genealogy.server.repository.PersonRepository;
import com.genealogy.server.repository.PublicationAccessRepository;
import com.genealogy.server.repository.PublicationRepository;
import com.genealogy.server.repository.UploadedFileRepository;
import com.genealogy.server.repository.UserRepository;
import com.genealogy.server.storage.BinaryStorage;
import com.genealogy.server.storage.StorageTransactions;
import com.genealogy.server.util.HashUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class UserService {

    private final UserRepository userRepository;
    private final BCryptPasswordEncoder passwordEncoder;
    private final PersonClaimRepository personClaimRepository;
    private final PersonRepository personRepository;
    private final PublicationAccessRepository publicationAccessRepository;
    private final RefreshTokenService refreshTokenService;
    private final PhotoService photoService;
    private final Object bootstrapLock = new Object();
    private PlatformTransactionManager transactionManager;
    private UploadedFileRepository uploadedFileRepository;
    private BinaryStorage binaryStorage;
    private PublicationRepository publicationRepository;
    private PublicationCleanupService publicationCleanupService;

    @Autowired(required = false)
    public void setTransactionManager(PlatformTransactionManager transactionManager) {
        this.transactionManager = transactionManager;
    }

    @Autowired(required = false)
    public void setUploadedFileRepository(UploadedFileRepository uploadedFileRepository) {
        this.uploadedFileRepository = uploadedFileRepository;
    }

    @Autowired(required = false)
    public void setBinaryStorage(BinaryStorage binaryStorage) {
        this.binaryStorage = binaryStorage;
    }

    @Autowired(required = false)
    public void setPublicationRepository(PublicationRepository publicationRepository) {
        this.publicationRepository = publicationRepository;
    }

    @Autowired(required = false)
    public void setPublicationCleanupService(PublicationCleanupService publicationCleanupService) {
        this.publicationCleanupService = publicationCleanupService;
    }

    public UserService(UserRepository userRepository,
                       BCryptPasswordEncoder passwordEncoder,
                       PersonClaimRepository personClaimRepository,
                       PersonRepository personRepository,
                       PublicationAccessRepository publicationAccessRepository,
                       RefreshTokenService refreshTokenService, PhotoService photoService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.personClaimRepository = personClaimRepository;
        this.personRepository = personRepository;
        this.publicationAccessRepository = publicationAccessRepository;
        this.refreshTokenService = refreshTokenService;
        this.photoService = photoService;
    }

    public User register(RegisterRequest request) {
        synchronized (bootstrapLock) {
            if (transactionManager != null) {
                return new TransactionTemplate(transactionManager).execute(status -> doRegister(request));
            }
            return doRegister(request);
        }
    }

    private User doRegister(RegisterRequest request) {
        if (userRepository.existsByUsername(request.getUsername())) {
            throw new BadRequestException("用户名已存在");
        }
        long userCount = userRepository.count();
        User user = new User();
        user.setUsername(request.getUsername());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setNickname(request.getNickname() != null ? request.getNickname() : request.getUsername());
        user.setRole(userCount == 0 ? "SUPER_ADMIN" : "USER");
        return userRepository.save(user);
    }

    /**
     * Authenticate user and return the User entity.
     * Supports legacy SHA-256 password auto-migration to BCrypt.
     */
    public User loginAndReturnUser(LoginRequest request) {
        User user = userRepository.findByUsername(request.getUsername())
                .orElseThrow(() -> new UnauthorizedException("用户名或密码错误"));

        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            // Legacy SHA-256 fallback + auto-migration
            if (HashUtils.sha256Hex(request.getPassword()).equals(user.getPassword())) {
                user.setPassword(passwordEncoder.encode(request.getPassword()));
                userRepository.save(user);
            } else {
                throw new UnauthorizedException("用户名或密码错误");
            }
        }
        return user;
    }

    public Optional<User> findByUsername(String username) {
        return userRepository.findByUsername(username);
    }

    public Optional<User> findById(Long id) {
        return userRepository.findById(id);
    }

    public boolean isAuthenticationAllowed(Long userId) {
        return userId != null;
    }

    public boolean isSuperAdmin(String username) {
        return userRepository.findByUsername(username)
                .map(u -> "SUPER_ADMIN".equals(u.getRole()))
                .orElse(false);
    }

    public boolean isAdmin(String username) {
        return userRepository.findByUsername(username)
                .map(u -> "SUPER_ADMIN".equals(u.getRole()) || "ADMIN".equals(u.getRole()))
                .orElse(false);
    }

    @Transactional
    public User createUser(String username, String password, String nickname, String role) {
        if (userRepository.existsByUsername(username)) {
            throw new BadRequestException("用户名已存在");
        }
        User user = new User();
        user.setUsername(username);
        user.setPassword(passwordEncoder.encode(password));
        user.setNickname(nickname != null ? nickname : username);
        user.setRole(("ADMIN".equals(role)) ? "ADMIN" : "USER");
        return userRepository.save(user);
    }

    public User createUser(String username, String password, String nickname) {
        return createUser(username, password, nickname, "USER");
    }

    @Transactional
    public void changeUserRole(Long userId, String newRole) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("用户不存在"));
        if ("SUPER_ADMIN".equals(user.getRole())) {
            throw new ForbiddenException("不能修改超级管理员的角色");
        }
        if (!"ADMIN".equals(newRole) && !"USER".equals(newRole)) {
            throw new BadRequestException("无效的角色");
        }
        user.setRole(newRole);
        userRepository.save(user);
    }

    @Transactional
    public void deleteUser(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("用户不存在"));
        if ("SUPER_ADMIN".equals(user.getRole())) {
            throw new ForbiddenException("不能删除超级管理员账号");
        }
        deleteUserLinks(user);
        revokeRefreshTokens(userId);
        userRepository.deleteById(userId);
    }

    @Transactional
    public int batchDeleteUsers(List<Long> userIds) {
        int deleted = 0;
        for (Long id : userIds) {
            User user = userRepository.findById(id).orElse(null);
            if (user == null || "SUPER_ADMIN".equals(user.getRole())) {
                continue;
            }
            deleteUserLinks(user);
            revokeRefreshTokens(id);
            userRepository.delete(user);
            deleted++;
        }
        return deleted;
    }

    private void deleteUserLinks(User user) {
        Long userId = user.getId();
        if (publicationRepository != null && publicationCleanupService != null) {
            for (Publication pub : publicationRepository.findByUserIdOrderByUpdatedAtDesc(userId)) {
                publicationCleanupService.cleanupAuxiliaryRecords(pub.getId());
            }
        }
        if (uploadedFileRepository != null && binaryStorage != null) {
            List<UploadedFile> uploadedFiles = uploadedFileRepository.findByOwnerUserId(userId);
            if (!uploadedFiles.isEmpty()) {
                uploadedFileRepository.deleteAll(uploadedFiles);
                for (UploadedFile file : uploadedFiles) {
                    if (file.getStorageKey() != null && !file.getStorageKey().isBlank()) {
                        StorageTransactions.deleteAfterCommit(binaryStorage, file.getStorageKey());
                    }
                }
            }
        }
        photoService.deletePhotosForUser(userId);
        photoService.deleteAvatarUrlIfLocal(user.getAvatarUrl());
        publicationAccessRepository.deleteByUserId(userId);
        personClaimRepository.deleteByUserId(userId);
    }

    @Transactional
    public void resetPassword(Long userId, String newPassword) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new NotFoundException("用户不存在"));
        if ("SUPER_ADMIN".equals(user.getRole())) {
            throw new ForbiddenException("不能通过管理员重置超级管理员密码");
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.save(user);
        revokeRefreshTokens(userId);
    }

    @Transactional
    public void changePassword(String username, String oldPassword, String newPassword) {
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("用户不存在"));
        if (!passwordEncoder.matches(oldPassword, user.getPassword())) {
            throw new BadRequestException("当前密码不正确");
        }
        user.setPassword(passwordEncoder.encode(newPassword));
        user.setTokenVersion(user.getTokenVersion() + 1);
        userRepository.save(user);
        revokeRefreshTokens(user.getId());
    }

    public void revokeRefreshTokensForUser(Long userId) {
        refreshTokenService.revokeAllForUser(userId);
    }

    private void revokeRefreshTokens(Long userId) {
        revokeRefreshTokensForUser(userId);
    }

    public void changeNickname(String username, String nickname) {
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("用户不存在"));
        user.setNickname(nickname);
        userRepository.save(user);
    }

    public List<User> listAllUsers() {
        return userRepository.findAll();
    }

    public Page<User> listUsers(String query, String role, Pageable pageable) {
        String normalizedQuery = query == null ? "" : query.trim();
        String normalizedRole = role == null ? "" : role.trim();
        if (!normalizedRole.isEmpty() && !normalizedQuery.isEmpty()) {
            return userRepository.findByRoleAndQuery(normalizedRole, normalizedQuery, pageable);
        }
        if (!normalizedRole.isEmpty()) {
            return userRepository.findByRole(normalizedRole, pageable);
        }
        if (!normalizedQuery.isEmpty()) {
            return userRepository.findByUsernameContainingIgnoreCaseOrNicknameContainingIgnoreCase(
                    normalizedQuery, normalizedQuery, pageable);
        }
        return userRepository.findAll(pageable);
    }

    /**
     * 批量读取用户头像，避免管理员用户列表对每个用户执行两次关联查询。
     */
    @Transactional(readOnly = true)
    public Map<Long, String> getAvatarUrls(Collection<Long> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }

        List<PersonClaim> claims = personClaimRepository.findByUserIdInAndStatus(userIds, "ACTIVE");
        Map<Long, Long> personIdByUserId = new HashMap<>();
        for (var claim : claims) {
            personIdByUserId.put(claim.getUserId(), claim.getPersonDbId());
        }

        List<Long> personIds = personIdByUserId.values().stream().distinct().sorted().toList();
        Map<Long, String> photoUrlByPersonId = new HashMap<>();
        for (Person person : personRepository.findAllById(personIds)) {
            if (person.getPhotoId() != null) {
                photoUrlByPersonId.put(person.getId(), "/api/photos/" + person.getPhotoId());
            }
        }

        Map<Long, String> result = new HashMap<>();
        for (User user : userRepository.findAllById(userIds)) {
            if (user.getAvatarUrl() != null && !user.getAvatarUrl().isBlank()) {
                result.put(user.getId(), user.getAvatarUrl());
            }
        }
        personIdByUserId.forEach((userId, personId) -> {
            if (!result.containsKey(userId)) {
                String avatarUrl = photoUrlByPersonId.get(personId);
                if (avatarUrl != null) {
                    result.put(userId, avatarUrl);
                }
            }
        });
        return result;
    }
}
