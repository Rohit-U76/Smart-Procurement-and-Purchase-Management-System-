# Meridian Procure — Java Spring Boot Backend

This directory contains the production Java 21 / Spring Boot 3.3 backend service matching the Meridian Procure REST API contract.

## Stack
- **Java 21** + **Spring Boot 3.3.5**
- **Spring Data JPA** (Hibernate) with H2 (dev) / PostgreSQL (prod)
- **Jakarta Bean Validation**

## Run Locally (requires JDK 21+ & Maven 3.9+)
```bash
cd backend-java
mvn spring-boot:run
```

The service exposes `/api/requisitions`, `/api/purchase-orders`, `/api/vendors`, and `/api/budgets` on port `8080` (configurable in `application.properties`).
