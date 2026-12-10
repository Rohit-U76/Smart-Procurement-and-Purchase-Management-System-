package com.meridian.procurement.repository;

import com.meridian.procurement.entity.ApprovalDelegation;
import com.meridian.procurement.enums.UserRole;
import java.time.LocalDate;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ApprovalDelegationRepository extends JpaRepository<ApprovalDelegation, String> {
    List<ApprovalDelegation> findByFromRoleAndActiveTrueAndValidUntilGreaterThanEqual(
        UserRole fromRole,
        LocalDate date
    );
}
