package com.meridian.procurement.dto;

import com.meridian.procurement.enums.UserRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class UserDtos {
    private UserDtos() {}

    public record CreateUserRequest(
        @NotBlank String fullName,
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8) String password,
        @NotBlank String department,
        UserRole role
    ) {}

    public record UpdateUserRequest(
        UserRole role,
        String department,
        Boolean active
    ) {}

    public record ResetPasswordRequest(
        @NotBlank @Size(min = 8) String newPassword
    ) {}

    public record ProfileUpdateRequest(
        String fullName,
        String department
    ) {}

    public record ChangePasswordRequest(
        @NotBlank String currentPassword,
        @NotBlank @Size(min = 8) String newPassword
    ) {}
}
