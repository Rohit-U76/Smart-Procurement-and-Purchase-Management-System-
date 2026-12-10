package com.meridian.procurement.repository;

import com.meridian.procurement.entity.ApprovalRule;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ApprovalRuleRepository extends JpaRepository<ApprovalRule, String> {
    List<ApprovalRule> findAllByOrderByMinAmountAsc();
}
