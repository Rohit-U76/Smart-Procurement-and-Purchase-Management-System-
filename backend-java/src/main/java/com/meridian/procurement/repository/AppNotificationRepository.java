package com.meridian.procurement.repository;

import com.meridian.procurement.entity.AppNotification;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppNotificationRepository extends JpaRepository<AppNotification, String> {
    List<AppNotification> findTop50ByOrderByTimestampDesc();
}
