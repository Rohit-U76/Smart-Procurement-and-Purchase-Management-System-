package com.meridian.procurement.repository;

import com.meridian.procurement.entity.GoodsReceipt;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GoodsReceiptRepository extends JpaRepository<GoodsReceipt, String> {}
