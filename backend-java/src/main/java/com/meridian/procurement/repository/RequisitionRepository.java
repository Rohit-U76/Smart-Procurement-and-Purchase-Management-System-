package com.meridian.procurement.repository;

import com.meridian.procurement.entity.Requisition;
import com.meridian.procurement.enums.RequisitionStatus;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RequisitionRepository extends JpaRepository<Requisition, String> {
    List<Requisition> findByStatusOrderByCreatedAtDesc(RequisitionStatus status);
    List<Requisition> findByDepartmentOrderByCreatedAtDesc(String department);
}
