package com.meridian.procurement.repository;

import com.meridian.procurement.entity.InventoryItem;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InventoryItemRepository extends JpaRepository<InventoryItem, String> {
    Optional<InventoryItem> findBySkuIgnoreCase(String sku);
}
