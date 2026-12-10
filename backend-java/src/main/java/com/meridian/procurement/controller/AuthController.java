package com.meridian.procurement.controller;

import com.meridian.procurement.dto.AuthDtos.AuthResponse;
import com.meridian.procurement.dto.AuthDtos.LoginRequest;
import com.meridian.procurement.dto.AuthDtos.SignupRequest;
import com.meridian.procurement.dto.AuthDtos.UserSummary;
import com.meridian.procurement.dto.UserDtos.ChangePasswordRequest;
import com.meridian.procurement.dto.UserDtos.ProfileUpdateRequest;
import com.meridian.procurement.entity.UserAccount;
import com.meridian.procurement.service.AuthService;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/status")
    public Map<String, Boolean> status() {
        return Map.of("hasUsers", authService.hasAnyUsers());
    }

    @PostMapping("/signup")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse signup(@Valid @RequestBody SignupRequest req) {
        return authService.signup(req);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @GetMapping("/me")
    public Map<String, UserSummary> me(@AuthenticationPrincipal UserAccount currentUser) {
        return Map.of("user", authService.toSummary(currentUser));
    }

    @PatchMapping("/profile")
    public Map<String, UserSummary> updateProfile(
        @AuthenticationPrincipal UserAccount currentUser,
        @RequestBody ProfileUpdateRequest req
    ) {
        return Map.of("user", authService.updateProfile(currentUser, req));
    }

    @PatchMapping("/password")
    public Map<String, String> changePassword(
        @AuthenticationPrincipal UserAccount currentUser,
        @Valid @RequestBody ChangePasswordRequest req
    ) {
        authService.changeOwnPassword(currentUser, req);
        return Map.of("message", "Password updated successfully.");
    }
}
