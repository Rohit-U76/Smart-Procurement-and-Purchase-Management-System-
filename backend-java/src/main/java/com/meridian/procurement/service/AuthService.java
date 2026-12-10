package com.meridian.procurement.service;

import com.meridian.procurement.dto.AuthDtos.AuthResponse;
import com.meridian.procurement.dto.AuthDtos.LoginRequest;
import com.meridian.procurement.dto.AuthDtos.SignupRequest;
import com.meridian.procurement.dto.AuthDtos.UserSummary;
import com.meridian.procurement.dto.UserDtos.ChangePasswordRequest;
import com.meridian.procurement.dto.UserDtos.CreateUserRequest;
import com.meridian.procurement.dto.UserDtos.ProfileUpdateRequest;
import com.meridian.procurement.dto.UserDtos.UpdateUserRequest;
import com.meridian.procurement.entity.AuditLog;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.enums.UserRole;
import com.meridian.procurement.exception.ResourceNotFoundException;
import com.meridian.procurement.exception.UnauthorizedActionException;
import com.meridian.procurement.repository.AuditLogRepository;
import com.meridian.procurement.repository.UserAccountRepository;
import com.meridian.procurement.security.JwtService;
import java.time.Instant;
import java.util.List;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserAccountRepository userRepository;
    private final AuditLogRepository auditLogRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;

    public AuthService(
        UserAccountRepository userRepository,
        AuditLogRepository auditLogRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService
    ) {
        this.userRepository = userRepository;
        this.auditLogRepository = auditLogRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
    }

    public boolean hasAnyUsers() {
        return userRepository.count() > 0;
    }

    @Transactional
    public AuthResponse signup(SignupRequest req) {
        if (userRepository.existsByEmailIgnoreCase(req.email())) {
            throw new IllegalArgumentException("An account with that email already exists.");
        }
        boolean isFirstUser = userRepository.count() == 0;
        UserRole assignedRole = isFirstUser
            ? UserRole.ADMIN
            : (req.role() == null || req.role() == UserRole.ADMIN ? UserRole.REQUESTER : req.role());

        UserAccount user = new UserAccount();
        user.setFullName(req.fullName().trim());
        user.setEmail(req.email().trim().toLowerCase());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setDepartment(req.department().trim());
        user.setRole(assignedRole);
        user.setActive(true);
        user.setLastLoginAt(Instant.now());

        UserAccount saved = userRepository.save(user);
        recordAudit(saved, "User", saved.getEmail(), "Account Registered", null, "Role: " + assignedRole);
        return new AuthResponse(jwtService.generateToken(saved), toSummary(saved));
    }

    @Transactional
    public AuthResponse login(LoginRequest req) {
        UserAccount user = userRepository.findByEmailIgnoreCase(req.email().trim())
            .orElseThrow(() -> new UnauthorizedActionException("Invalid email or password."));
        if (!user.isActive()) {
            throw new UnauthorizedActionException("This account has been deactivated by an Administrator.");
        }
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new UnauthorizedActionException("Invalid email or password.");
        }
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);
        recordAudit(user, "Session", user.getEmail(), "User Signed In", null, null);
        return new AuthResponse(jwtService.generateToken(user), toSummary(user));
    }

    public List<UserSummary> listUsers() {
        return userRepository.findAll().stream().map(this::toSummary).toList();
    }

    @Transactional
    public UserSummary adminCreateUser(UserAccount actor, CreateUserRequest req) {
        if (userRepository.existsByEmailIgnoreCase(req.email())) {
            throw new IllegalArgumentException("An account with that email already exists.");
        }
        UserAccount user = new UserAccount();
        user.setFullName(req.fullName().trim());
        user.setEmail(req.email().trim().toLowerCase());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setDepartment(req.department().trim());
        user.setRole(req.role() != null ? req.role() : UserRole.REQUESTER);
        user.setActive(true);

        UserAccount saved = userRepository.save(user);
        recordAudit(actor, "User", saved.getEmail(), "Admin Created User", null, saved.getRole().name());
        return toSummary(saved);
    }

    @Transactional
    public UserSummary adminUpdateUser(UserAccount actor, String targetId, UpdateUserRequest req) {
        UserAccount user = userRepository.findById(targetId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        if (user.getId().equals(actor.getId()) && Boolean.FALSE.equals(req.active())) {
            throw new IllegalArgumentException("You cannot deactivate your own active Admin account.");
        }
        String prev = user.getRole() + " (" + (user.isActive() ? "Active" : "Inactive") + ")";
        if (req.role() != null) user.setRole(req.role());
        if (req.department() != null && !req.department().isBlank()) user.setDepartment(req.department().trim());
        if (req.active() != null) user.setActive(req.active());

        UserAccount saved = userRepository.save(user);
        String next = saved.getRole() + " (" + (saved.isActive() ? "Active" : "Inactive") + ")";
        recordAudit(actor, "User", saved.getEmail(), "Updated User Access", prev, next);
        return toSummary(saved);
    }

    @Transactional
    public void adminResetPassword(UserAccount actor, String targetId, String newPassword) {
        UserAccount user = userRepository.findById(targetId)
            .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        recordAudit(actor, "User", user.getEmail(), "Admin Reset Password", null, null);
    }

    @Transactional
    public UserSummary updateProfile(UserAccount actor, ProfileUpdateRequest req) {
        if (req.fullName() != null && !req.fullName().isBlank()) actor.setFullName(req.fullName().trim());
        if (req.department() != null && !req.department().isBlank()) actor.setDepartment(req.department().trim());
        UserAccount saved = userRepository.save(actor);
        recordAudit(saved, "User", saved.getEmail(), "Updated Profile", null, saved.getDepartment());
        return toSummary(saved);
    }

    @Transactional
    public void changeOwnPassword(UserAccount actor, ChangePasswordRequest req) {
        if (!passwordEncoder.matches(req.currentPassword(), actor.getPasswordHash())) {
            throw new IllegalArgumentException("Current password is incorrect.");
        }
        actor.setPasswordHash(passwordEncoder.encode(req.newPassword()));
        userRepository.save(actor);
        recordAudit(actor, "User", actor.getEmail(), "Changed Account Password", null, null);
    }

    public UserSummary toSummary(UserAccount u) {
        return new UserSummary(u.getId(), u.getFullName(), u.getEmail(), u.getDepartment(), u.getRole(), u.isActive());
    }

    private void recordAudit(
        UserAccount actor,
        String entityType,
        String entityId,
        String action,
        String prev,
        String next
    ) {
        AuditLog log = new AuditLog();
        log.setActorId(actor.getId());
        log.setActorName(actor.getFullName());
        log.setActorRole(actor.getRole());
        log.setEntityType(entityType);
        log.setEntityId(entityId);
        log.setAction(action);
        log.setPreviousValue(prev);
        log.setNewValue(next);
        auditLogRepository.save(log);
    }
}
