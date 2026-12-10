package com.meridian.procurement.dto;

import com.meridian.procurement.enums.UserRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {
    private AuthDtos() {}

    public record SignupRequest(
        @NotBlank String fullName,
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8) String password,
        @NotBlank String department,
        UserRole role
    ) {}

    public record LoginRequest(
        @NotBlank @Email String email,
        @NotBlank String password
    ) {}

    public record UserSummary(
        String id,
        String fullName,
        String email,
        String department,
        UserRole role,
        boolean active
    ) {}

    public record AuthResponse(
        String token,
        UserSummary user
    ) {}
}
