package com.meridian.procurement.controller;

import com.meridian.procurement.dto.AuthDtos.UserSummary;
import com.meridian.procurement.dto.UserDtos.CreateUserRequest;
import com.meridian.procurement.dto.UserDtos.ResetPasswordRequest;
import com.meridian.procurement.dto.UserDtos.UpdateUserRequest;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.service.AuthService;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final AuthService authService;

    public UserController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping
    public Map<String, List<UserSummary>> listUsers() {
        return Map.of("users", authService.listUsers());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, UserSummary> createUser(
        @AuthenticationPrincipal UserAccount actor,
        @Valid @RequestBody CreateUserRequest req
    ) {
        return Map.of("user", authService.adminCreateUser(actor, req));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, UserSummary> updateUser(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @RequestBody UpdateUserRequest req
    ) {
        return Map.of("user", authService.adminUpdateUser(actor, id, req));
    }

    @PostMapping("/{id}/reset-password")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String, String> resetPassword(
        @AuthenticationPrincipal UserAccount actor,
        @PathVariable String id,
        @Valid @RequestBody ResetPasswordRequest req
    ) {
        authService.adminResetPassword(actor, id, req.newPassword());
        return Map.of("message", "Password reset completed.");
    }
}
