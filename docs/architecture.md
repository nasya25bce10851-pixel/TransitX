# TransitX — Stage 1 Architecture Specification

## Directory Responsibilities

- **`client/`**: Self-contained React + Vite single-page application using JavaScript, Tailwind CSS v4, React Router, Lucide React, Recharts, and Leaflet.
  - `src/components/common/`: Shared layout and system verification components (`Navbar`, `Footer`, `HealthStatusPanel`).
  - `src/layouts/`: Structural route wrappers (`MainLayout`).
  - `src/pages/`: Top-level views mapped to React Router routes (`LandingPage`, `ArchitecturePage`, `NotFoundPage`).
  - `src/services/`: Fetch clients for communicating with `/api/*` endpoints.
- **`server/`**: Modular Express REST API service.
  - `src/config/env.js`: Loads `.env` configuration and normalizes CORS origins and ports.
  - `src/controllers/healthController.js`: Implements `GET /api/health` diagnostics payload.
  - `src/routes/healthRoutes.js`: Binds health routes.
  - `src/middleware/errorHandler.js`: Handles unmatched routes (`404`) and unhandled exceptions (`500`).
  - `src/utils/logger.js`: Consistent timestamped server logging.
- **`docs/`**: System documentation, API contracts, and architectural decisions.

## API Contract (Stage 1)

### `GET /api/health`

- **Response `200 OK`**:
  ```json
  {
    "status": "ok",
    "service": "TransitX API",
    "version": "1.0.0",
    "stage": "Stage 1 — Foundation",
    "environment": "development",
    "uptimeSeconds": 0,
    "timestamp": "ISO-8601 string"
  }
  ```
