package com.meridian.procurement.repository;

import com.meridian.procurement.entity.DepartmentBudget;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DepartmentBudgetRepository extends JpaRepository<DepartmentBudget, String> {
    Optional<DepartmentBudget> findByDepartment(String department);
}
